import crypto from "node:crypto";
import type { User } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import {
  computeDeliveryFee,
  DietType,
  evaluateBudget,
  evaluateDishForUser,
  GuardrailError,
} from "../guardrails/index.js";
import { computeTravelMinutes } from "./catalog.js";

export interface AddToCartParams {
  dish_id: string;
  quantity?: number;
  action?: "add" | "set" | "remove";
  replace_cart?: boolean;
}

/**
 * Deterministic SHA-256 hash of cart restaurant + sorted (dishId:quantity) pairs.
 * Used to bind preview_order confirmation_ids so any cart edit invalidates old tokens.
 */
export function computeCartSnapshotHash(
  restaurantId: string | null,
  items: Array<{ dishId: string; quantity: number }>
): string {
  const canonical = items
    .slice()
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => `${i.dishId}:${i.quantity}`)
    .join("|");
  return crypto
    .createHash("sha256")
    .update(`${restaurantId || "none"}::${canonical}`)
    .digest("hex");
}

export async function viewCart(user: User) {
  const cart = await prisma.cart.findUnique({
    where: { userId: user.id },
    include: {
      restaurant: true,
      items: {
        include: { dish: true },
        orderBy: { dishId: "asc" },
      },
    },
  });

  if (!cart || cart.items.length === 0 || !cart.restaurant) {
    return {
      is_empty: true,
      restaurant: null,
      items: [],
      subtotal: 0,
      delivery_fee: 0,
      total_amount: 0,
      eta_minutes: 0,
      budget_check: evaluateBudget(0, user.budget),
      cart_snapshot_hash: computeCartSnapshotHash(null, []),
    };
  }

  const subtotal = cart.items.reduce(
    (sum, item) => sum + item.dish.price * item.quantity,
    0
  );
  const deliveryFee = computeDeliveryFee(subtotal);
  const maxPrep = Math.max(...cart.items.map((item) => item.dish.prepMinutes));
  const travelMinutes = computeTravelMinutes(
    user.lat,
    user.lng,
    cart.restaurant.lat,
    cart.restaurant.lng
  );
  const etaMinutes = maxPrep + travelMinutes;
  const budgetCheck = evaluateBudget(subtotal, user.budget);

  return {
    is_empty: false,
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
      cuisine: cart.restaurant.cuisine,
      is_open: cart.restaurant.isOpen,
    },
    items: cart.items.map((item) => ({
      dish_id: item.dishId,
      name: item.dish.name,
      unit_price: item.dish.price,
      quantity: item.quantity,
      line_total: item.dish.price * item.quantity,
      veg_type: item.dish.vegType,
      jain_friendly: item.dish.jainFriendly,
      allergens: item.dish.allergens,
      spice_level: item.dish.spiceLevel,
    })),
    subtotal,
    delivery_fee: deliveryFee,
    total_amount: subtotal + deliveryFee,
    eta_minutes: etaMinutes,
    budget_check: budgetCheck,
    cart_snapshot_hash: computeCartSnapshotHash(
      cart.restaurantId,
      cart.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity }))
    ),
  };
}

export async function addToCart(user: User, params: AddToCartParams) {
  if (!params || typeof params.dish_id !== "string" || !params.dish_id.trim()) {
    throw new GuardrailError("INVALID_INPUT", "dish_id is required.", 400);
  }

  const dishId = params.dish_id.trim();
  const action = params.action || "add";
  const quantity = params.quantity ?? 1;

  const dish = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new GuardrailError("NOT_FOUND", `Dish "${dishId}" was not found.`, 404);
  }

  // Handle removal without triggering add guardrails
  if (action === "remove" || (action === "set" && quantity <= 0)) {
    const existingCart = await prisma.cart.findUnique({ where: { userId: user.id } });
    if (existingCart) {
      await prisma.cartItem.deleteMany({
        where: { cartId: existingCart.id, dishId },
      });
      const remaining = await prisma.cartItem.count({
        where: { cartId: existingCart.id },
      });
      if (remaining === 0) {
        await prisma.cart.update({
          where: { id: existingCart.id },
          data: { restaurantId: null },
        });
      }
    }
    return viewCart(user);
  }

  if (quantity < 1 || !Number.isInteger(quantity)) {
    throw new GuardrailError("INVALID_INPUT", "Quantity must be a positive integer.", 400);
  }

  // HARD GUARDRAIL 1: Closed restaurant check (M2)
  if (!dish.restaurant.isOpen) {
    throw new GuardrailError(
      "RESTAURANT_CLOSED",
      `${dish.restaurant.name} (${dish.restaurant.id}) is currently closed and cannot accept orders.`,
      400,
      { restaurant_id: dish.restaurant.id, is_open: false }
    );
  }

  // HARD GUARDRAIL 2 & 3: Allergen & Diet enforcement in code (M5)
  const safety = evaluateDishForUser(
    { diet: user.diet as DietType, allergens: user.allergens },
    {
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
    }
  );

  if (!safety.safe) {
    const alternatives = await prisma.dish.findMany({
      where: { restaurantId: dish.restaurantId, id: { not: dish.id } },
      take: 25,
    });
    const safeAlternatives = alternatives
      .filter(
        (alt) =>
          evaluateDishForUser(
            { diet: user.diet as DietType, allergens: user.allergens },
            {
              name: alt.name,
              vegType: alt.vegType,
              jainFriendly: alt.jainFriendly,
              allergens: alt.allergens,
            }
          ).safe
      )
      .slice(0, 3)
      .map((a) => ({ id: a.id, name: a.name, price: a.price, spice_level: a.spiceLevel }));

    throw new GuardrailError(
      safety.errorCode || "DIET_VIOLATION",
      safety.blockedReason || "Dish violates user dietary/allergen guardrails.",
      400,
      {
        dish_id: dish.id,
        dish_name: dish.name,
        matched_allergens: safety.matchedAllergens,
        user_diet: user.diet,
        safe_alternatives: safeAlternatives,
      }
    );
  }

  // Ensure cart exists
  let cart = await prisma.cart.findUnique({
    where: { userId: user.id },
    include: { items: true },
  });

  if (!cart) {
    cart = await prisma.cart.create({
      data: { userId: user.id, restaurantId: dish.restaurantId },
      include: { items: true },
    });
  } else if (
    cart.restaurantId &&
    cart.restaurantId !== dish.restaurantId &&
    cart.items.length > 0
  ) {
    if (params.replace_cart) {
      await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
      await prisma.cart.update({
        where: { id: cart.id },
        data: { restaurantId: dish.restaurantId },
      });
    } else {
      throw new GuardrailError(
        "MIXED_RESTAURANT_CART",
        `Your cart currently has items from restaurant ${cart.restaurantId}. Clear the cart or pass replace_cart=true to switch to ${dish.restaurant.name} (${dish.restaurantId}).`,
        409,
        {
          current_restaurant_id: cart.restaurantId,
          requested_restaurant_id: dish.restaurantId,
        }
      );
    }
  } else if (!cart.restaurantId) {
    await prisma.cart.update({
      where: { id: cart.id },
      data: { restaurantId: dish.restaurantId },
    });
  }

  const existingItem = await prisma.cartItem.findUnique({
    where: { cartId_dishId: { cartId: cart.id, dishId } },
  });

  if (existingItem) {
    const newQty = action === "set" ? quantity : existingItem.quantity + quantity;
    await prisma.cartItem.update({
      where: { id: existingItem.id },
      data: { quantity: newQty },
    });
  } else {
    await prisma.cartItem.create({
      data: { cartId: cart.id, dishId, quantity },
    });
  }

  return viewCart(user);
}

export async function clearCart(user: User) {
  const cart = await prisma.cart.findUnique({ where: { userId: user.id } });
  if (cart) {
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    await prisma.cart.update({
      where: { id: cart.id },
      data: { restaurantId: null },
    });
  }
  return viewCart(user);
}
