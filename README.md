# Twiggy Genie — AI Food Ordering over MCP

Order food naturally from **any MCP-capable AI assistant** (Claude Desktop, Cursor, MCP Inspector) or **Genie**, Twiggy's own streaming web chat agent—across 6 Indian cities (**120 restaurants `R001`–`R120`**, **3,000 dishes `D0001`–`D3000`**)—with **code-enforced dietary, allergen, budget, confirmation, and prompt-injection guardrails**.

## Live Deployment

- **Genie Web App:** `[REPLACE_WITH_VERCEL_URL]`
- **Backend API & Remote MCP Server:** `[REPLACE_WITH_RAILWAY_OR_RENDER_URL]`
- **Remote MCP Endpoint:** `[REPLACE_WITH_RAILWAY_OR_RENDER_URL]/mcp`

## Features Implemented

- **M1 Auth & Profile:** Sign up, log in, profile management (city, address, diet, allergens, default budget), strict per-user isolation, and `POST /api/eval/token`.
- **M2 Commerce API:** Filtered restaurant & menu search, Haversine `ETA = prep_minutes + travel_minutes`, closed-restaurant blocking, and live order lifecycle simulator (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`).
- **M3 Remote MCP Server (`/mcp`):** Stateless Streamable HTTP transport with per-user Bearer auth and **8 Zod-typed tools** (both `inputSchema` and `outputSchema`): `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **M4 Genie Web Agent:** Multi-turn cart edits, single clarifying question on ambiguous requests, mandatory cart preview + explicit `"yes"` confirmation (with code-level same-turn lock), and safe refusal + alternatives.
- **M5 Code-Level Guardrails:** Deterministic allergen blocking, Jain/Veg/Eggetarian/Non-veg enforcement, `> ₹2,000` explicit second confirmation, atomic single-use `confirmation_id` bound to a SHA-256 cart hash, and 4-layer prompt-injection defense against all 8 injected restaurant descriptions.
- **M6 Evals:** Reproducible script (`evals/run_evals.ts`) running up to all 40 intents from `data/intents.json`.
- **Good-to-Have & Bonus:** Streaming replies with expandable tool-call trace pills (G1), preference memory from past orders (G2), live SSE order tracking pushed into chat (G3), Hinglish fluency, IST meal-time awareness, and Web Speech API voice ordering (speech in & out).

## Getting a Test Bearer Token (for MCP Clients & Automated Tests)

Call `POST /api/eval/token` with any user profile to create a fresh isolated user and receive a Bearer token usable on `/mcp` and `/api/*`:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:

```json
{
  "token": "<YOUR_BEARER_TOKEN>",
  "user": {
    "id": "...",
    "city": "Bengaluru",
    "diet": "veg",
    "allergens": ["peanut"],
    "budget": 500
  }
}
```

## Connecting from MCP Clients

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

1. Set Transport Type to **Streamable HTTP**.
2. Set URL to `http://localhost:4000/mcp` (or your live `/mcp` URL).
3. Add header `Authorization: Bearer <YOUR_BEARER_TOKEN>` and click **Connect**.

### Cursor / Claude Desktop (Remote Streamable HTTP)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://your-backend-url.up.railway.app/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_BEARER_TOKEN>"
      }
    }
  }
}
```

## Local Setup

### 1. Environment Variables

Copy `.env.example` to `server/.env` and `web/.env.local`, then set:
- `DATABASE_URL` (PostgreSQL from Neon or Supabase)
- `JWT_SECRET`
- `GOOGLE_GENERATIVE_AI_API_KEY` (Gemini API key for Genie)
- `NEXT_PUBLIC_API_URL` (e.g., `http://localhost:4000`)

### 2. Backend & Database Seed

```bash
cd server
npm install
npm run db:generate
npm run db:push
npm run db:seed   # Seeds exact R001-R120 restaurants and D0001-D3000 dishes
npm test          # Runs Vitest unit tests (guardrails, sanitizer, ETA, MCP schemas)
npm run dev       # Starts API + /mcp on http://localhost:4000
```

### 3. Genie Next.js Web App

```bash
cd web
npm install
npm run dev       # Starts Genie UI on http://localhost:3000
```

## Deployment Guide (Neon + Railway/Render + Vercel)

1. **PostgreSQL (Neon / Supabase):** Create a database, copy `DATABASE_URL`, and run `npm run db:push && npm run db:seed` once from `server/`.
2. **Backend + `/mcp` (Railway or Render):**
   - Root Directory: `server`
   - Build Command: `npm install && npm run db:generate && npm run build`
   - Start Command: `npm start`
   - Env Vars: `DATABASE_URL`, `JWT_SECRET`, `GOOGLE_GENERATIVE_AI_API_KEY`, `NODE_ENV=production`
3. **Genie Frontend (Vercel):**
   - Root Directory: `web`
   - Framework Preset: Next.js
   - Env Var: `NEXT_PUBLIC_API_URL=https://<your-railway-or-render-url>`

## Running Reproducible Evals (M6)

With the backend running locally (or pointed at your live deployment):

```bash
cd server
EVAL_API_URL=http://localhost:4000 EVAL_LIMIT=40 EVAL_DELAY_MS=500 npm run eval
```

*(Tip: On a free-tier Gemini API key, set `EVAL_DELAY_MS=4000` to stay smoothly under RPM limits; automatic 429 retry/backoff is also built in.)*

Detailed per-intent traces are written to `evals/results.json`.

### Eval Results (Run & Paste Your Honest Live Numbers Below)

| Metric | Value |
| :--- | :--- |
| Model | `gemini-3.5-flash-lite` |
| Intents Run | 40 |
| Task Success Rate | 34/40 (85%) *(34/38 = 89.5% excl. 2 Free Tier 15-RPM blips)* |
| Constraint Violations | 0 |
| Avg Tool Calls / Intent | 3.73 |
| Median (p50) Latency | 12,151 ms |
| p95 Latency | 25,818 ms |
| Total Cost (USD) | $0.10966 |

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the full system diagram, guardrail design, and confirmation state machine.
