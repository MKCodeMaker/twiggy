import { tool } from "ai";
import type { User } from "@prisma/client";
import { GuardrailError } from "../guardrails/index.js";
import {
  addToCartSchema,
  cancelOrderSchema,
  getMenuSchema,
  placeOrderSchema,
  previewOrderSchema,
  searchRestaurantsSchema,
  trackOrderSchema,
  viewCartSchema,
} from "../mcp/schemas.js";
import { getMenu, searchRestaurants } from "../services/catalog.js";
import { addToCart, viewCart } from "../services/cart.js";
import { cancelOrder, placeOrder, previewOrder, trackOrder } from "../services/order.js";

function serializeToolError(err: unknown) {
  if (err instanceof GuardrailError) {
    return err.toJSON();
  }
  return {
    ok: false,
    error_code: "INTERNAL_ERROR",
    message: err instanceof Error ? err.message : "Unexpected error executing tool.",
  };
}

/**
 * Creates the 8 Vercel AI SDK tools bound to the authenticated user,
 * sharing the exact same Zod schemas and Commerce Service Layer as /mcp.
 *
 * Includes a code-level same-turn confirmation lock:
 * If preview_order is called in the current turn, place_order is blocked in that
 * same turn so Genie can NEVER skip waiting for explicit user confirmation ("yes").
 */
export function createGenieTools(user: User) {
  let previewCalledThisTurn = false;

  return {
    search_restaurants: tool({
      description:
        "Search Twiggy restaurants by city, cuisine, dish query, diet, price, spice, rating, and delivery ETA.",
      parameters: searchRestaurantsSchema,
      execute: async (args) => {
        try {
          const data = await searchRestaurants(user, args);
          return { ok: true, ...data };
        } catch (err) {
          return serializeToolError(err);
        }
      },
    }),

    get_menu: tool({
      description:
        "Get the menu for a restaurant (R001-R120) with per-dish ETA, spice level, allergens, and safety flags.",
      parameters: getMenuSchema,
      execute: async (args) => {
        try {
          const data = await getMenu(user, args);
          return { ok: true, ...data };
        } catch (err) {
          return serializeToolError(err);
        }
      },
    }),

    add_to_cart: tool({
      description:
        "Add, update, or remove a dish (D0001-D3000) in the user's cart. Enforces closed-restaurant, allergen, and diet guardrails in code.",
      parameters: addToCartSchema,
      execute: async (args) => {
        try {
          const data = await addToCart(user, args);
          return { ok: true, ...data };
        } catch (err) {
          return serializeToolError(err);
        }
      },
    }),

    view_cart: tool({
      description: "View the user's current cart, totals, ETA, and budget warnings.",
      parameters: viewCartSchema,
      execute: async () => {
        try {
          const data = await viewCart(user);
          return { ok: true, ...data };
        } catch (err) {
          return serializeToolError(err);
        }
      },
    }),

    preview_order: tool({
      description:
        "Validate the cart and create a 10-minute confirmation_id. Show the summary to the user and wait for explicit 'yes' before placing the order.",
      parameters: previewOrderSchema,
      execute: async (args) => {
        try {
          previewCalledThisTurn = true;
          const data = await previewOrder(user, args);
          return { ok: true, ...data };
        } catch (err) {
          return serializeToolError(err);
        }
      },
    }),

    place_order: tool({
      description:
        "Place the order using a valid confirmation_id from preview_order ONLY after the user explicitly confirmed in a separate message.",
      parameters: placeOrderSchema,
      execute: async (args) => {
        if (previewCalledThisTurn) {
          return {
            ok: false,
            error_code: "CONFIRMATION_WAIT_REQUIRED",
            message:
              "You just called preview_order in this turn. Present the order summary to the user and wait for their explicit confirmation in the next message before calling place_order.",
          };
        }
        try {
          const data = await placeOrder(user, args);
          return { ok: true, ...data };
        } catch (err) {
          return serializeToolError(err);
        }
      },
    }),

    track_order: tool({
      description: "Track live status and timeline of an order belonging to the user.",
      parameters: trackOrderSchema,
      execute: async (args) => {
        try {
          const data = await trackOrder(user, args.order_id);
          return { ok: true, ...data };
        } catch (err) {
          return serializeToolError(err);
        }
      },
    }),

    cancel_order: tool({
      description: "Cancel an order belonging to the user (allowed only while PLACED or ACCEPTED).",
      parameters: cancelOrderSchema,
      execute: async (args) => {
        try {
          const data = await cancelOrder(user, args.order_id, args.reason);
          return { ok: true, ...data };
        } catch (err) {
          return serializeToolError(err);
        }
      },
    }),
  };
}
