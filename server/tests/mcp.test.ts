import { describe, expect, it } from "vitest";
import {
  addToCartSchema,
  cancelOrderOutputSchema,
  cancelOrderSchema,
  cartOutputSchema,
  getMenuSchema,
  placeOrderOutputSchema,
  placeOrderSchema,
  previewOrderOutputSchema,
  previewOrderSchema,
  REQUIRED_MCP_TOOLS,
  searchRestaurantsOutputSchema,
  searchRestaurantsSchema,
  trackOrderSchema,
  viewCartSchema,
} from "../src/mcp/schemas.js";
import { formatToolError } from "../src/mcp/server.js";
import { GuardrailError } from "../src/guardrails/index.js";

describe("MCP Tool Contract & Typed Input/Output Schemas (M3)", () => {
  it("declares all 8 mandatory MCP tool names verbatim", () => {
    expect(REQUIRED_MCP_TOOLS).toEqual([
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "view_cart",
      "preview_order",
      "place_order",
      "track_order",
      "cancel_order",
    ]);
  });

  it("validates input schemas for all 8 tools", () => {
    expect(
      searchRestaurantsSchema.safeParse({
        city: "Bengaluru",
        veg_only: true,
        max_price: 300,
        max_eta_minutes: 30,
        min_spice: 3,
      }).success
    ).toBe(true);

    expect(getMenuSchema.safeParse({ restaurant_id: "R001", max_spice: 2 }).success).toBe(true);
    expect(getMenuSchema.safeParse({ restaurant_id: "" }).success).toBe(false);

    expect(addToCartSchema.safeParse({ dish_id: "D0001", quantity: 2 }).success).toBe(true);
    expect(addToCartSchema.safeParse({ dish_id: "D0001", quantity: -1 }).success).toBe(false);

    expect(viewCartSchema.safeParse({}).success).toBe(true);
    expect(previewOrderSchema.safeParse({}).success).toBe(true);

    // place_order MUST require a non-empty confirmation_id
    expect(placeOrderSchema.safeParse({}).success).toBe(false);
    expect(placeOrderSchema.safeParse({ confirmation_id: "" }).success).toBe(false);
    expect(
      placeOrderSchema.safeParse({
        confirmation_id: "550e8400-e29b-41d4-a716-446655440000",
        high_value_confirmed: true,
      }).success
    ).toBe(true);

    expect(trackOrderSchema.safeParse({ order_id: "ORD-1234ABCD" }).success).toBe(true);
    expect(
      cancelOrderSchema.safeParse({ order_id: "ORD-1234ABCD", reason: "Changed mind" }).success
    ).toBe(true);
  });

  it("validates typed top-level output schemas", () => {
    expect(
      searchRestaurantsOutputSchema.safeParse({
        ok: true,
        city: "Bengaluru",
        count: 0,
        restaurants: [],
      }).success
    ).toBe(true);

    expect(
      cartOutputSchema.safeParse({
        ok: true,
        is_empty: true,
        restaurant: null,
        items: [],
        subtotal: 0,
        delivery_fee: 0,
        total_amount: 0,
        eta_minutes: 0,
        budget_check: {
          userBudget: 500,
          totalAmount: 0,
          overBudget: false,
          budgetExcess: 0,
          requiresHighValueReconfirm: false,
          warnings: [],
        },
        cart_snapshot_hash: "abc",
      }).success
    ).toBe(true);

    expect(
      previewOrderOutputSchema.safeParse({
        ok: true,
        confirmation_id: "550e8400-e29b-41d4-a716-446655440000",
        expires_at: new Date().toISOString(),
        restaurant: { id: "R001", name: "Chaat Hub 1", city: "Bengaluru", cuisine: "South Indian", is_open: true },
        items: [],
        subtotal: 250,
        delivery_fee: 0,
        total_amount: 250,
        eta_minutes: 22,
        delivery_address: "100 Feet Road, Indiranagar, Bengaluru",
        budget_check: {
          userBudget: 500,
          totalAmount: 250,
          overBudget: false,
          budgetExcess: 0,
          requiresHighValueReconfirm: false,
          warnings: [],
        },
        requires_high_value_reconfirm: false,
        next_step: "Ask user for confirmation.",
      }).success
    ).toBe(true);

    expect(
      placeOrderOutputSchema.safeParse({
        ok: true,
        order_id: "ORD-1234ABCD",
        status: "PLACED",
        restaurant: { id: "R001", name: "Chaat Hub 1", city: "Bengaluru" },
        items: [{ dish_id: "D0001", name: "Mysore Masala Dosa", unit_price: 250, quantity: 1 }],
        subtotal: 250,
        delivery_fee: 0,
        total_amount: 250,
        eta_minutes: 22,
        delivery_address: "100 Feet Road, Indiranagar, Bengaluru",
        created_at: new Date().toISOString(),
      }).success
    ).toBe(true);

    expect(
      cancelOrderOutputSchema.safeParse({
        ok: true,
        order_id: "ORD-1234ABCD",
        status: "CANCELLED",
        message: "Order cancelled.",
      }).success
    ).toBe(true);
  });

  it("formats GuardrailError into structured MCP isError tool payload", () => {
    const err = new GuardrailError(
      "ALLERGEN_VIOLATION",
      "Dish contains peanut.",
      400,
      { matched_allergens: ["peanut"] }
    );
    const formatted = formatToolError(err);
    expect(formatted.isError).toBe(true);
    const parsed = JSON.parse(formatted.content[0].text);
    expect(parsed.ok).toBe(false);
    expect(parsed.error_code).toBe("ALLERGEN_VIOLATION");
    expect(parsed.details.matched_allergens).toEqual(["peanut"]);
  });
});
