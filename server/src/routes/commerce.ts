import { Router, type Response } from "express";
import { z } from "zod";
import { GuardrailError } from "../guardrails/index.js";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth.js";
import { getMenu, searchRestaurants } from "../services/catalog.js";
import { addToCart, clearCart, viewCart } from "../services/cart.js";
import {
  cancelOrder,
  getUserOrderHistory,
  placeOrder,
  previewOrder,
  trackOrder,
} from "../services/order.js";
import { orderEvents, type OrderStatusEvent } from "../services/simulator.js";

export const commerceRouter = Router();

const addToCartBodySchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.coerce.number().int().min(0).optional(),
  action: z.enum(["add", "set", "remove"]).optional(),
  replace_cart: z.boolean().optional(),
});

const previewOrderBodySchema = z.object({
  delivery_address: z.string().min(1).optional(),
});

const placeOrderBodySchema = z.object({
  confirmation_id: z.string().min(1),
  high_value_confirmed: z.boolean().optional(),
});

const cancelOrderBodySchema = z.object({
  reason: z.string().max(300).optional(),
});

function parseOptionalNumber(val: unknown): number | undefined {
  if (val === undefined || val === null || val === "") return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function handleServiceError(res: Response, err: unknown) {
  if (err instanceof GuardrailError) {
    res.status(err.statusCode).json(err.toJSON());
    return;
  }
  console.error("Commerce route error:", err);
  res.status(500).json({ ok: false, error_code: "INTERNAL_ERROR", message: "Unexpected server error." });
}

commerceRouter.get("/restaurants", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const result = await searchRestaurants(req.user!, {
      city: typeof q.city === "string" ? q.city : undefined,
      cuisine: typeof q.cuisine === "string" ? q.cuisine : undefined,
      query: typeof q.query === "string" ? q.query : undefined,
      veg_only: q.veg_only === "true",
      jain_only: q.jain_only === "true",
      max_price: parseOptionalNumber(q.max_price),
      min_spice: parseOptionalNumber(q.min_spice),
      max_spice: parseOptionalNumber(q.max_spice),
      min_rating: parseOptionalNumber(q.min_rating),
      max_eta_minutes: parseOptionalNumber(q.max_eta_minutes),
      open_only: q.open_only === "false" ? false : true,
      limit: parseOptionalNumber(q.limit) ?? 10,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    handleServiceError(res, err);
  }
});

commerceRouter.get("/restaurants/:id/menu", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const result = await getMenu(req.user!, {
      restaurant_id: req.params.id,
      veg_only: q.veg_only === "true",
      jain_only: q.jain_only === "true",
      max_price: parseOptionalNumber(q.max_price),
      min_spice: parseOptionalNumber(q.min_spice),
      max_spice: parseOptionalNumber(q.max_spice),
      query: typeof q.query === "string" ? q.query : undefined,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    handleServiceError(res, err);
  }
});

commerceRouter.get("/cart", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const cart = await viewCart(req.user!);
    res.json({ ok: true, ...cart });
  } catch (err) {
    handleServiceError(res, err);
  }
});

commerceRouter.post("/cart/items", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = addToCartBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error_code: "INVALID_INPUT", error: parsed.error.flatten() });
      return;
    }
    const cart = await addToCart(req.user!, parsed.data);
    res.json({ ok: true, ...cart });
  } catch (err) {
    handleServiceError(res, err);
  }
});

commerceRouter.delete("/cart", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const cart = await clearCart(req.user!);
    res.json({ ok: true, ...cart });
  } catch (err) {
    handleServiceError(res, err);
  }
});

commerceRouter.post("/orders/preview", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = previewOrderBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ ok: false, error_code: "INVALID_INPUT", error: parsed.error.flatten() });
      return;
    }
    const preview = await previewOrder(req.user!, parsed.data);
    res.json({ ok: true, ...preview });
  } catch (err) {
    handleServiceError(res, err);
  }
});

commerceRouter.post("/orders", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = placeOrderBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error_code: "INVALID_INPUT", error: parsed.error.flatten() });
      return;
    }
    const order = await placeOrder(req.user!, parsed.data);
    res.status(201).json({ ok: true, ...order });
  } catch (err) {
    handleServiceError(res, err);
  }
});

commerceRouter.get("/orders", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const history = await getUserOrderHistory(req.user!, 10);
    res.json({ ok: true, orders: history });
  } catch (err) {
    handleServiceError(res, err);
  }
});

commerceRouter.get("/orders/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const order = await trackOrder(req.user!, req.params.id);
    res.json({ ok: true, ...order });
  } catch (err) {
    handleServiceError(res, err);
  }
});

commerceRouter.post("/orders/:id/cancel", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = cancelOrderBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ ok: false, error_code: "INVALID_INPUT", error: parsed.error.flatten() });
      return;
    }
    const result = await cancelOrder(req.user!, req.params.id, parsed.data.reason);
    res.json({ ok: true, ...result });
  } catch (err) {
    handleServiceError(res, err);
  }
});

/**
 * Live Order Tracking over Server-Sent Events (G3).
 */
commerceRouter.get("/orders/:id/stream", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const current = await trackOrder(req.user!, req.params.id);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    res.write(
      `data: ${JSON.stringify({
        orderId: current.order_id,
        status: current.status,
        eta_minutes: current.eta_minutes,
        timestamp: current.updated_at,
        message: `Current status: ${current.status}`,
      })}\n\n`
    );

    if (current.status === "DELIVERED" || current.status === "CANCELLED") {
      res.end();
      return;
    }

    const listener = (evt: OrderStatusEvent) => {
      if (evt.userId !== req.user!.id) return;
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
      if (evt.status === "DELIVERED" || evt.status === "CANCELLED") {
        orderEvents.off(`order:${current.order_id}`, listener);
        res.end();
      }
    };

    orderEvents.on(`order:${current.order_id}`, listener);

    req.on("close", () => {
      orderEvents.off(`order:${current.order_id}`, listener);
    });
  } catch (err) {
    handleServiceError(res, err);
  }
});
