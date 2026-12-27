# Twiggy with Genie

Order food from **any MCP-capable AI assistant** (Claude Desktop, Cursor, MCP Inspector) or through **Genie**, Twiggy's streaming web chat agent — powered by a remote **Streamable HTTP MCP server (`/mcp`)**, a **simulated commerce API**, and **code-enforced safety guardrails**.

## Live Deployment

- **Genie Web App (Vercel):** [https://twiggy-wheat.vercel.app](https://twiggy-wheat.vercel.app)
- **Backend API (Render):** [https://twiggy-awe.onrender.com](https://twiggy-awe.onrender.com)
- **Remote MCP Endpoint:** `https://twiggy-awe.onrender.com/mcp`
- **Health Check:** [https://twiggy-awe.onrender.com/health](https://twiggy-awe.onrender.com/health)

## What It Does

- **Remote MCP Server (`/mcp`):** Stateless Streamable HTTP endpoint with per-user Bearer auth exposing **8 Zod-typed tools** (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Genie Web Agent:** Streaming chat interface with visible tool-call traces, structured order receipt cards, multi-turn cart edits, past-order preference memory, live SSE order status updates, Hinglish + IST meal-time awareness, and Web Speech API voice input/output.
- **Simulated Commerce Backend:** 120 restaurants (`R001`–`R120`, including 9 closed) and 3,000 dishes (`D0001`–`D3000`) across 6 Indian cities, Haversine ETA (`prep_minutes + travel_minutes`), and an automated order status simulator (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`).
- **Code-Enforced Guardrails:** Hard blocks on user allergens and dietary rules (`jain`, `veg`, `eggetarian`, `nonveg`), mandatory `preview_order` -> single-use SHA-256 `confirmation_id` -> `place_order` flow with a same-turn lock, explicit re-confirmation above ₹2,000, and 4-layer sanitization against prompt-injected restaurant descriptions.
- **Per-User Isolation & Eval Auth:** Signup/login, editable user profiles, Instant Demo mode, and `POST /api/eval/token` to mint isolated test users.

## Quick Start for Evaluators

### 1. Get an Isolated Bearer Token

```bash
curl -X POST [https://twiggy-awe.onrender.com/api/eval/token](https://twiggy-awe.onrender.com/api/eval/token) \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Returns `{"token": "<YOUR_BEARER_TOKEN>", "user": {...}}` usable on both `/mcp` and `/api/*`.

### 2. Connect via MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

- **Transport:** Streamable HTTP
- **URL:** `https://twiggy-awe.onrender.com/mcp`
- **Header:** `Authorization: Bearer <YOUR_BEARER_TOKEN>`

### 3. Connect via Cursor / Claude Desktop

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "[https://twiggy-awe.onrender.com/mcp](https://twiggy-awe.onrender.com/mcp)",
      "headers": {
        "Authorization": "Bearer <YOUR_BEARER_TOKEN>"
      }
    }
  }
}
```

## Evaluation Results

Executed across all **40 intents** in `data/intents.json` via `evals/run_evals.ts` (traces in [`evals/results.json`](./evals/results.json)):

| Metric | Value |
| :--- | :--- |
| Model | `gemini-3.5-flash-lite` |
| Intents Run | 40 |
| Task Success Rate | 34/40 (85.0%) *(34/38 = 89.5% excl. 2 Free Tier 15-RPM rate-limit blips)* |
| Constraint Violations | 0 |
| Avg Tool Calls / Intent | 3.73 |
| Median (p50) Latency | 12,151 ms |
| p95 Latency | 25,818 ms |
| Total Cost (USD) | $0.10966 |
| Unit & MCP Tests (`npm test`) | 16/16 passed |

Reproduce against the live server or localhost:

```bash
cd server
EVAL_API_URL=[https://twiggy-awe.onrender.com](https://twiggy-awe.onrender.com) EVAL_LIMIT=40 EVAL_DELAY_MS=4000 npm run eval
```

## Tech Stack

- **Server & MCP:** Node.js, TypeScript, Express 4, `@modelcontextprotocol/sdk`, Prisma ORM, Neon PostgreSQL, Zod, JWT
- **Agent & Frontend:** Vercel AI SDK (`ai`, `@ai-sdk/google`, `@ai-sdk/react`), `gemini-3.5-flash-lite`, Next.js 15, Tailwind CSS v4, SSE, Web Speech API

## Local Setup

1. Copy `.env.example` to `server/.env` and `web/.env.local` and fill in `DATABASE_URL`, `JWT_SECRET`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GENIE_MODEL=gemini-3.5-flash-lite`, and `NEXT_PUBLIC_API_URL=http://localhost:4000`.
2. Start the backend (`http://localhost:4000`):
   ```bash
   cd server
   npm install
   npm run db:generate && npm run db:push && npm run db:seed
   npm test
   npm run dev
   ```
3. Start Genie UI (`http://localhost:3000`):
   ```bash
   cd web
   npm install
   npm run dev
   ```

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the system diagram, data model, guardrail layers, and confirmation state machine.

## AI Usage Log

- Used AI coding assistance for scaffolding boilerplate, Prisma/Zod schema drafting, UI styling iterations, and debugging `@ai-sdk/google` Gemini 3 `thoughtSignature` compatibility.
- All architecture decisions, guardrail logic, dataset verification, live debugging, and 40-intent eval analysis were reviewed, tested, and verified end-to-end by me.
