import { Router } from "express";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { convertToCoreMessages, generateText, streamText } from "ai";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth.js";
import { getUserOrderHistory } from "../services/order.js";
import { viewCart } from "../services/cart.js";
import { buildGenieSystemPrompt } from "../agent/prompt.js";
import { createGenieTools } from "../agent/tools.js";

export const chatRouter = Router();

const MODEL_ID = process.env.GENIE_MODEL || "gemini-3.5-flash-lite";

// Gemini 3+ requires thoughtSignature on replayed functionCall parts in multi-step tool loops.
// Inject Google's documented sentinel on outgoing functionCall parts when omitted by @ai-sdk/google v1.
const google = createGoogleGenerativeAI({
  fetch: async (url, init) => {
    if (init?.body && typeof init.body === "string") {
      try {
        const body = JSON.parse(init.body);
        if (Array.isArray(body.contents)) {
          for (const content of body.contents) {
            if (Array.isArray(content?.parts)) {
              for (const part of content.parts) {
                if (
                  part?.functionCall &&
                  !part.thoughtSignature &&
                  !part.thought_signature
                ) {
                  part.thoughtSignature = "skip_thought_signature_validator";
                }
              }
            }
          }
          init = { ...init, body: JSON.stringify(body) };
        }
      } catch {
        // Leave non-JSON bodies untouched
      }
    }
    return fetch(url, init);
  },
});

const syncChatSchema = z.object({
  messages: z.array(
    z.object({
      role: z.enum(["user", "assistant", "system"]),
      content: z.string(),
    })
  ),
});

/**
 * Streaming Genie Chat Endpoint (M4 + G1 + G2).
 * Streams assistant replies + live tool-call traces compatible with @ai-sdk/react useChat().
 */
chatRouter.post("/chat", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      res.status(500).json({
        ok: false,
        error_code: "MISSING_API_KEY",
        message: "Server is missing GOOGLE_GENERATIVE_AI_API_KEY environment variable.",
      });
      return;
    }

    const user = req.user!;
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    if (rawMessages.length === 0) {
      res.status(400).json({
        ok: false,
        error_code: "INVALID_INPUT",
        message: "messages array is required.",
      });
      return;
    }

    const recentOrders = await getUserOrderHistory(user, 3);
    const system = buildGenieSystemPrompt(user, recentOrders);
    const tools = createGenieTools(user);

    const result = streamText({
      model: google(MODEL_ID),
      system,
      messages: convertToCoreMessages(rawMessages),
      tools,
      maxSteps: 12,
      temperature: 0.2,
      onError: ({ error }) => {
        console.error("Streaming chat step error:", error);
      },
    });

    result.pipeDataStreamToResponse(res, {
      getErrorMessage: (err) =>
        err instanceof Error ? err.message : "Genie encountered an error.",
    });
  } catch (err) {
    console.error("Streaming chat error:", err);
    if (!res.headersSent) {
      res.status(500).json({
        ok: false,
        error_code: "INTERNAL_ERROR",
        message: "Genie encountered an error processing your request.",
      });
    }
  }
});

/**
 * Non-streaming Genie Chat Endpoint (used by Phase 4 reproducible eval harness M6).
 * Returns final text, full tool-call trace, token usage, latencyMs, and resulting cart state.
 */
chatRouter.post("/chat/sync", requireAuth, async (req: AuthenticatedRequest, res) => {
  const startedAt = Date.now();
  try {
    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      res.status(500).json({
        ok: false,
        error_code: "MISSING_API_KEY",
        message: "Server is missing GOOGLE_GENERATIVE_AI_API_KEY environment variable.",
      });
      return;
    }

    const parsed = syncChatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error_code: "INVALID_INPUT",
        error: parsed.error.flatten(),
      });
      return;
    }

    const user = req.user!;
    const recentOrders = await getUserOrderHistory(user, 3);
    const system = buildGenieSystemPrompt(user, recentOrders);
    const tools = createGenieTools(user);

    const result = await generateText({
      model: google(MODEL_ID),
      system,
      messages: parsed.data.messages,
      tools,
      maxSteps: 12,
      temperature: 0.2,
    });

    const toolCalls = result.steps.flatMap((step) =>
      step.toolCalls.map((tc) => ({
        toolName: tc.toolName,
        args: tc.args,
      }))
    );

    const toolResults = result.steps.flatMap((step) =>
      step.toolResults.map((tr) => ({
        toolName: tr.toolName,
        result: tr.result,
      }))
    );

    const cart = await viewCart(user);

    res.json({
      ok: true,
      model: MODEL_ID,
      text: result.text,
      toolCalls,
      toolResults,
      usage: result.usage,
      latencyMs: Date.now() - startedAt,
      cart,
    });
  } catch (err) {
    console.error("Sync chat error:", err);
    res.status(500).json({
      ok: false,
      error_code: "INTERNAL_ERROR",
      message: err instanceof Error ? err.message : "Failed to run Genie turn.",
    });
  }
});
