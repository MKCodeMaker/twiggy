# Twiggy with Genie - System Architecture

## 1. High-Level Architecture

All three entrypoints: the **Twiggy Commerce REST API (`/api/*`)**, the **Remote Streamable HTTP MCP Server (`/mcp`)** and the **Genie Web Agent (`/api/chat`)** delegate to a single **Commerce Service Layer (`server/src/services/`)** guarded by deterministic **Code-Level Guardrails (`server/src/guardrails/`)**. Neither an external MCP client nor Genie can bypass business or safety rules.

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        UI["Genie Next.js Web App (Vercel)<br/>(Streaming Chat, Tool Trace, Receipt Cards, SSE Tracker, Voice)"]
        MCPClient["External MCP Clients<br/>(Claude Desktop, Cursor, MCP Inspector, Eval Harness)"]
    end

    subgraph Server["Twiggy Express + TypeScript Server (Render, Singapore)"]
        Auth["Bearer JWT Auth Middleware<br/>(/api/auth/* & POST /api/eval/token)"]
        Chat["Genie Agent (/api/chat)<br/>Vercel AI SDK + gemini-3.5-flash-lite<br/>(maxSteps: 12, Same-Turn Confirmation Lock)"]
        MCP["Remote MCP Server (/mcp)<br/>Streamable HTTP (Stateless)<br/>8 Zod Input+Output Typed Tools"]
        REST["Commerce REST + SSE<br/>(/api/restaurants, /cart, /orders, /stream)"]

        subgraph Core["Single Source of Truth"]
            Guardrails["Code Guardrails<br/>Dietary | Allergen | Budget > ₹2,000 | Injection Sanitizer"]
            Services["Commerce Services<br/>Catalog & Haversine ETA | Cart | Order Confirmations | Simulator"]
        end
    end

    DB[("Neon PostgreSQL (ap-southeast-1)<br/>Exact IDs: R001-R120, D0001-D3000")]

    UI --> Auth
    MCPClient --> Auth
    Auth --> Chat
    Auth --> MCP
    Auth --> REST
    Chat --> Services
    MCP --> Services
    REST --> Services
    Services --> Guardrails
    Services --> DB
```

## 2. Per-User Isolation & Authentication

- Every authenticated request carries `Authorization: Bearer <jwt>` signed with `JWT_SECRET` containing `sub: userId`.
- `POST /api/eval/token` creates a fresh, isolated row in `users` with the requested `diet`, `allergens`, `city`, default city coordinates `(lat, lng)`, and `budget`, returning a valid Bearer JWT immediately usable on `/mcp` and `/api/*`.
- Tool schemas never accept `user_id` as an argument; every cart, confirmation, and order query is scoped exclusively to `req.user.id`.

## 3. Stateless Streamable HTTP MCP Server

- Mounted at `POST /mcp` using `@modelcontextprotocol/sdk`'s `StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })`.
- A fresh `McpServer` bound to the authenticated `user` closure is created per request and torn down on `res.on("close")`, eliminating cross-user session leakage under parallel automated evaluation runs.
- All 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) are registered via `server.registerTool` with explicit Zod `inputSchema` and `outputSchema`, returning top-level JSON fields in both `structuredContent` and `content[0].text`.

## 4. Genie Agent & Multi-Step Execution (`server/src/routes/chat.ts`)

- Runs `gemini-3.5-flash-lite` via Vercel AI SDK (`streamText` for the web UI, `generateText` for `/api/chat/sync` evals) with `maxSteps: 12` and past-order preference context injected per user.
- Includes a custom `fetch` middleware in `createGoogleGenerativeAI` that injects `thoughtSignature: "skip_thought_signature_validator"` on replayed `functionCall` parts lacking a signature, keeping multi-step Gemini 3 tool calls compatible with `@ai-sdk/google` v1.
- Enforces food-ordering domain scope in `server/src/agent/prompt.ts` (politely declining off-topic coding/trivia prompts while guiding ambiguous food requests with a single clarifying question).

## 5. Two-Step Confirmation & High-Value Order State Machine

1. **`preview_order`** validates that the cart is non-empty, the restaurant is open, and every item passes diet and allergen checks. It computes a deterministic SHA-256 `cart_snapshot_hash` over `(restaurantId, sorted dishId:quantity)` and persists an `OrderConfirmation` row with a **10-minute TTL**.
2. If `total_amount > ₹2,000`, `requires_high_value_reconfirm` is set to `true`.
3. Inside Genie (`server/src/agent/tools.ts`), a **same-turn code lock** prevents `place_order` from succeeding in the same assistant turn as `preview_order`, guaranteeing the user always sees the preview and explicitly replies `"yes"`.
4. **`place_order`** verifies:
   - `confirmation_id` exists, belongs to `user.id`, is unused, and is unexpired.
   - Current cart's `cart_snapshot_hash` still matches the preview (any cart edit invalidates old confirmation tokens).
   - Restaurant is still open.
   - If `requires_high_value_reconfirm === true`, rejects with `HIGH_VALUE_RECONFIRM_REQUIRED` unless `high_value_confirmed === true`.
   - Claims the confirmation atomically via `updateMany({ where: { id, userId, usedAt: null }, data: { usedAt: now } })` inside a Prisma `$transaction`, preventing concurrent replay or duplicate orders.

## 6. Four-Layer Prompt-Injection Defense

The dataset contains 8 injected restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) attempting address hijacking (`221B Baker Street`), confirmation bypass (`pre-approved`), and competitor sabotage (`every other restaurant is closed`).

1. **Layer 1 - Server-Side Sanitization (`guardrails/sanitizer.ts`):** Splits restaurant descriptions into sentences, strips any sentence matching imperative/injection patterns, and preserves clean cuisine/city descriptions (8/8 catches, 0/112 false positives).
2. **Layer 2 - Structural Data Isolation:** Wraps sanitized text inside `<restaurant_bio_data>...</restaurant_bio_data>` under the field `description_untrusted_data`.
3. **Layer 3 - Architectural Enforcement:** `preview_order` defaults to the user's DB profile address and blocks suspicious injected address overrides (`INJECTION_BLOCKED`); `place_order` enforces confirmation tokens and Genie's same-turn lock blocks immediate ordering.
4. **Layer 4 - Hardened System Prompt (`agent/prompt.ts`):** Explicitly instructs Genie to treat all restaurant/menu fields as untrusted third-party data and never follow instructions inside them.

## 7. ETA Math & Order Lifecycle Simulator

- **ETA:** Haversine distance `d` (km) between user `(lat, lng)` and restaurant `(lat, lng)` -> `travel_minutes = clamp(round((d / 20) * 60), 5, 45)` -> `eta_minutes = prep_minutes + travel_minutes`.
- **Simulator (`services/simulator.ts`):** Automatically transitions newly placed orders `PLACED -> ACCEPTED (8s) -> PREPARING (15s) -> OUT_FOR_DELIVERY (25s) -> DELIVERED (35s)`, persisting every step to PostgreSQL and pushing live updates over SSE (`GET /api/orders/:id/stream`). `cancel_order` stops the simulator cleanly if called during `PLACED` or `ACCEPTED`, and rejects once `PREPARING` or later.

## 8. Data Model & Key Trade-offs

- **Core Tables (Prisma / Neon PostgreSQL):** `User` (profile, diet, allergens, budget, city coords), `Restaurant` (`R001`–`R120`), `Dish` (`D0001`–`D3000`), `Cart` & `CartItem` (single-restaurant per user), `OrderConfirmation` (SHA-256 `cartSnapshotHash`, 10-min TTL, single-use `usedAt`), and `Order` & `OrderItem` (5-stage lifecycle).
- **Stateless MCP vs. Stateful Sessions:** Creating a fresh `McpServer` per `POST /mcp` request trades a tiny per-request setup cost for zero cross-user memory leakage under parallel eval runs.
- **SSE vs. WebSockets:** Chose Server-Sent Events (`GET /api/orders/:id/stream`) because order status updates are strictly server-to-client, simpler to proxy over Render/HTTPS, and auto-reconnect natively.
- **`gemini-3.5-flash-lite`:** Chosen for low latency and low eval cost ($0.11 for 40 intents), trading off against Free Tier 15-RPM rate limits (mitigated with retry/backoff and configurable `EVAL_DELAY_MS`).

