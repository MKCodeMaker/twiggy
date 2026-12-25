import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { authRouter } from "./routes/auth.js";
import { evalRouter } from "./routes/eval.js";
import { commerceRouter } from "./routes/commerce.js";
import { mcpRouter } from "./routes/mcp.js";
import { chatRouter } from "./routes/chat.js";

export const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Accept",
      "Mcp-Session-Id",
      "Last-Event-ID",
    ],
    exposedHeaders: ["Mcp-Session-Id"],
  })
);
app.use(express.json({ limit: "1mb" }));

app.get("/", (_req, res) => {
  res.json({
    service: "Twiggy Genie Backend, MCP Server & Agent API",
    status: "ok",
    endpoints: {
      health: "GET /health",
      eval_token: "POST /api/eval/token",
      mcp: "POST /mcp (Streamable HTTP, Authorization: Bearer <token>)",
      chat: "POST /api/chat (Streaming) | POST /api/chat/sync (Eval)",
      auth: "POST /api/auth/signup | POST /api/auth/login | GET/PATCH /api/profile",
      commerce: "GET /api/restaurants | GET /api/restaurants/:id/menu | /api/cart | /api/orders",
    },
  });
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "twiggy-genie-server", status: "healthy" });
});

app.use("/api", authRouter);
app.use("/api", evalRouter);
app.use("/api", commerceRouter);
app.use("/api", chatRouter);
app.use("/mcp", mcpRouter);

if (process.env.NODE_ENV !== "test") {
  app.listen(config.port, () => {
    console.log(`Twiggy Genie server running on http://localhost:${config.port}`);
    console.log(`Remote MCP endpoint ready at http://localhost:${config.port}/mcp`);
  });
}
