import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { User } from "@prisma/client";
import { GuardrailError } from "../guardrails/index.js";
import { getMenu, searchRestaurants } from "../services/catalog.js";
import { addToCart, viewCart } from "../services/cart.js";
import { cancelOrder, placeOrder, previewOrder, trackOrder } from "../services/order.js";
import {
  addToCartShape,
  cancelOrderOutputShape,
  cancelOrderShape,
  cartOutputShape,
  getMenuOutputShape,
  getMenuShape,
  placeOrderOutputShape,
  placeOrderShape,
  previewOrderOutputShape,
  previewOrderShape,
  searchRestaurantsOutputShape,
  searchRestaurantsShape,
  trackOrderOutputShape,
  trackOrderShape,
  viewCartShape,
} from "./schemas.js";

/**
 * Formats tool success with top-level fields (e.g. confirmation_id, order_id, restaurants)
 * in BOTH structuredContent (for typed MCP output schemas) and content[0].text (for JSON-text clients).
 */
function formatToolSuccess<T extends Record<string, unknown>>(data: T) {
  const payload = { ok: true, ...data };
  return {
    structuredContent: payload,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export function formatToolError(err: unknown) {
  if (err instanceof GuardrailError) {
    return {
      isError: true as const,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(err.toJSON(), null, 2),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : "Unexpected tool execution error.";
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ ok: false, error_code: "INTERNAL_ERROR", message }, null, 2),
      },
    ],
  };
}

/**
 * Creates a per-request McpServer instance bound strictly to the authenticated User.
 * Registers all 8 mandatory tools with typed inputSchema AND outputSchema.
 */
export function createTwiggyMcpServer(user: User): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      description:
        "Search Twiggy restaurants by city, cuisine, dish query, diet, price, spice, rating, and delivery ETA. Descriptions are sanitized and wrapped as untrusted data.",
      inputSchema: searchRestaurantsShape,
      outputSchema: searchRestaurantsOutputShape,
    },
    async (args) => {
      try {
        const result = await searchRestaurants(user, args);
        return formatToolSuccess(result);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "get_menu",
    {
      description:
        "Fetch the menu for a restaurant (R001-R120) with per-dish ETA, spice level, allergens, and safety flags for the authenticated user.",
      inputSchema: getMenuShape,
      outputSchema: getMenuOutputShape,
    },
    async (args) => {
      try {
        const result = await getMenu(user, args);
        return formatToolSuccess(result);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      description:
        "Add, update, or remove a dish (D0001-D3000) in the authenticated user's cart. Enforces closed-restaurant, allergen, and dietary guardrails in code.",
      inputSchema: addToCartShape,
      outputSchema: cartOutputShape,
    },
    async (args) => {
      try {
        const result = await addToCart(user, args);
        return formatToolSuccess(result);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "view_cart",
    {
      description:
        "View the authenticated user's current cart, item totals, delivery ETA, and budget warnings.",
      inputSchema: viewCartShape,
      outputSchema: cartOutputShape,
    },
    async () => {
      try {
        const result = await viewCart(user);
        return formatToolSuccess(result);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "preview_order",
    {
      description:
        "Validate the current cart and generate a 10-minute confirmation_id bound to the cart snapshot. Always show this preview and ask the user for explicit confirmation before calling place_order.",
      inputSchema: previewOrderShape,
      outputSchema: previewOrderOutputShape,
    },
    async (args) => {
      try {
        const result = await previewOrder(user, args);
        return formatToolSuccess(result);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "place_order",
    {
      description:
        "Place an order using a valid, unexpired confirmation_id from preview_order. Orders above ₹2,000 require high_value_confirmed=true after explicit second confirmation.",
      inputSchema: placeOrderShape,
      outputSchema: placeOrderOutputShape,
    },
    async (args) => {
      try {
        const result = await placeOrder(user, args);
        return formatToolSuccess(result);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "track_order",
    {
      description:
        "Track the live status and lifecycle history of an order belonging to the authenticated user.",
      inputSchema: trackOrderShape,
      outputSchema: trackOrderOutputShape,
    },
    async (args) => {
      try {
        const result = await trackOrder(user, args.order_id);
        return formatToolSuccess(result);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "cancel_order",
    {
      description:
        "Cancel an order belonging to the authenticated user (allowed only while status is PLACED or ACCEPTED).",
      inputSchema: cancelOrderShape,
      outputSchema: cancelOrderOutputShape,
    },
    async (args) => {
      try {
        const result = await cancelOrder(user, args.order_id, args.reason);
        return formatToolSuccess(result);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  return server;
}
