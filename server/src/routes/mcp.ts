import { Router, type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { authenticateBearerToken } from "../middleware/auth.js";
import { createTwiggyMcpServer } from "../mcp/server.js";

export const mcpRouter = Router();

/**
 * Remote MCP Endpoint at /mcp (Streamable HTTP — Stateless per-request mode).
 *
 * Hardening details:
 * - Full try/catch around auth & transport so Express 4 never hangs on errors.
 * - Normalizes missing/partial Accept headers so simple JSON-RPC clients and curl
 *   tests do not hit 406 Not Acceptable, while full MCP clients work seamlessly.
 * - enableJsonResponse: true ensures clean JSON-RPC responses for stateless requests.
 */
mcpRouter.post("/", async (req: Request, res: Response) => {
  try {
    const user = await authenticateBearerToken(req.headers.authorization);
    if (!user) {
      res.status(401).json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message:
            "Unauthorized: missing or invalid Bearer token. Obtain one via POST /api/eval/token or /api/auth/login.",
        },
        id: null,
      });
      return;
    }

    // Ensure Accept header satisfies MCP Streamable HTTP transport even for minimal HTTP clients
    const accept = (req.headers.accept || "").toLowerCase();
    if (!accept.includes("application/json") || !accept.includes("text/event-stream")) {
      req.headers.accept = "application/json, text/event-stream";
    }

    const server = createTwiggyMcpServer(user);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on("close", () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP Streamable HTTP error:", err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal MCP server error.",
        },
        id: null,
      });
    }
  }
});

// Stateless Streamable HTTP spec: GET and DELETE return 405 JSON-RPC Method Not Allowed
mcpRouter.get("/", (_req: Request, res: Response) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed. Use POST /mcp with Authorization: Bearer <token>.",
    },
    id: null,
  });
});

mcpRouter.delete("/", (_req: Request, res: Response) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed in stateless Streamable HTTP mode.",
    },
    id: null,
  });
});
