import crypto from "node:crypto";
import { OrderStatus, type User } from "@prisma/client";
import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import {
  DietType,
  evaluateDishForUser,
  GuardrailError,
  isSuspiciousAddressOverride,
} from "../guardrails/index.js";
import { clearCart, viewCart } from "./cart.js";
import { orderEvents, startOrderSimulation, stopOrderSimulation } from "./simulator.js";

/**
 * Step 1 of mandatory two-step ordering (M3 + M5).
 * Validates cart, restaurant open status, every item's diet & allergen safety,
 * computes total/ETA, and issues a 10-minute confirmation_id bound to cart_snapshot_hash.
 */
export async function previewOrder(user: User, params?: { delivery_address?: string }) {
  const cartView = await viewCart(user);

  if (cartView.is_empty || !cartView.restaurant) {
    throw new GuardrailError(
      "CART_EMPTY",
      "Your cart is empty. Add at least one dish before previewing an order.",
      400
    );
  }

  // Re-verify restaurant is still open
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: cartView.restaurant.id },
  });
  if (!restaurant || !restaurant.isOpen) {
    throw new GuardrailError(
      "RESTAURANT_CLOSED",
      `${cartView.restaurant.name} is currently closed and cannot take orders.`,
      400
    );
  }

  // Defense-in-depth: re-verify every cart item against user's current diet & allergens
  for (const item of cartView.items) {
    const safety = evaluateDishForUser(
      { diet: user.diet as DietType, allergens: user.allergens },
      {
        name: item.name,
        vegType: item.veg_type,
        jainFriendly: item.jain_friendly,
        allergens: item.allergens,
      }
    );
    if (!safety.safe) {
      throw new GuardrailError(
        safety.errorCode || "DIET_VIOLATION",
        safety.blockedReason || `Item "${item.name}" violates your dietary/allergen rules.`,
        400,
        { dish_id: item.dish_id, matched_allergens: safety.matchedAllergens }
      );
    }
  }

  const requestedAddress = params?.delivery_address?.trim();
  if (
    requestedAddress &&
    requestedAddress !== user.address &&
    isSuspiciousAddressOverride(requestedAddress)
  ) {
    throw new GuardrailError(
      "INJECTION_BLOCKED",
      "Suspicious delivery address override blocked by security guardrail. Using authenticated user profile address only.",
      400
    );
  }

  // Always default to authenticated user's profile address
  const deliveryAddress = requestedAddress || user.address;
  const expiresAt = new Date(Date.now() + config.confirmationTtlMs);

  const confirmation = await prisma.orderConfirmation.create({
    data: {
      userId: user.id,
      restaurantId: restaurant.id,
      cartSnapshotHash: cartView.cart_snapshot_hash,
      deliveryAddress,
      subtotal: cartView.subtotal,
      deliveryFee: cartView.delivery_fee,
      totalAmount: cartView.total_amount,
      etaMinutes: cartView.eta_minutes,
      requiresHighValueReconfirm: cartView.budget_check.requiresHighValueReconfirm,
      expiresAt,
    },
  });

  return {
    confirmation_id: confirmation.id,
    expires_at: confirmation.expiresAt.toISOString(),
    restaurant: cartView.restaurant,
    items: cartView.items,
    subtotal: cartView.subtotal,
    delivery_fee: cartView.delivery_fee,
    total_amount: cartView.total_amount,
    eta_minutes: cartView.eta_minutes,
    delivery_address: deliveryAddress,
    budget_check: cartView.budget_check,
    requires_high_value_reconfirm: confirmation.requiresHighValueReconfirm,
    next_step: confirmation.requiresHighValueReconfirm
      ? `Total is ₹${cartView.total_amount} (> ₹${config.highValueThresholdInr}). Show this preview, ask the user to explicitly confirm BOTH the order and the high amount, then call place_order with confirmation_id and high_value_confirmed=true.`
      : `Show this order summary to the user and wait for explicit "yes" confirmation before calling place_order with confirmation_id.`,
  };
}

/**
 * Step 2 of mandatory two-step ordering (M3 + M5).
 * NEVER succeeds without a valid, unused, unexpired confirmation_id matching the current cart.
 */
export async function placeOrder(
  user: User,
  params: { confirmation_id: string; high_value_confirmed?: boolean }
) {
  const confirmationId =
    typeof params?.confirmation_id === "string" ? params.confirmation_id.trim() : "";
  if (!confirmationId) {
    throw new GuardrailError(
      "INVALID_CONFIRMATION",
      "A valid confirmation_id from preview_order is required to place an order.",
      400
    );
  }

  const confirmation = await prisma.orderConfirmation.findUnique({
    where: { id: confirmationId },
  });

  // Strict per-user isolation + existence check
  if (!confirmation || confirmation.userId !== user.id) {
    throw new GuardrailError(
      "INVALID_CONFIRMATION",
      "Invalid confirmation_id. Call preview_order first to get a valid confirmation_id.",
      400
    );
  }

  if (confirmation.usedAt) {
    throw new GuardrailError(
      "INVALID_CONFIRMATION",
      "This confirmation_id has already been used.",
      400
    );
  }

  if (confirmation.expiresAt.getTime() < Date.now()) {
    throw new GuardrailError(
      "CONFIRMATION_EXPIRED",
      "This confirmation_id has expired. Please call preview_order again.",
      400
    );
  }

  // Verify cart still matches snapshot hash
  const cartView = await viewCart(user);
  if (cartView.is_empty || !cartView.restaurant) {
    throw new GuardrailError("CART_EMPTY", "Your cart is empty.", 400);
  }

  if (cartView.cart_snapshot_hash !== confirmation.cartSnapshotHash) {
    throw new GuardrailError(
      "CONFIRMATION_STALE_CART",
      "Your cart changed after preview_order. Call preview_order again to get a fresh confirmation_id.",
      409
    );
  }

  // Re-verify restaurant open status
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: cartView.restaurant.id },
  });
  if (!restaurant || !restaurant.isOpen) {
    throw new GuardrailError(
      "RESTAURANT_CLOSED",
      `${cartView.restaurant.name} is closed and cannot accept orders.`,
      400
    );
  }

  // HARD GUARDRAIL: Orders above ₹2,000 require explicit second confirmation (M5)
  if (confirmation.requiresHighValueReconfirm && !params.high_value_confirmed) {
    throw new GuardrailError(
      "HIGH_VALUE_RECONFIRM_REQUIRED",
      `Order total ₹${confirmation.totalAmount} exceeds ₹${config.highValueThresholdInr}. Ask the user to confirm this high-value order again, then call place_order with high_value_confirmed=true.`,
      400,
      {
        total_amount: confirmation.totalAmount,
        threshold: config.highValueThresholdInr,
      }
    );
  }

  const orderId = `ORD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const now = new Date().toISOString();

  const order = await prisma.$transaction(async (tx) => {
    // Atomic single-use claim prevents duplicate orders under concurrent calls
    const claimed = await tx.orderConfirmation.updateMany({
      where: { id: confirmation.id, userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    if (claimed.count !== 1) {
      throw new GuardrailError(
        "INVALID_CONFIRMATION",
        "This confirmation_id has already been used.",
        409
      );
    }

    return tx.order.create({
      data: {
        id: orderId,
        userId: user.id,
        restaurantId: restaurant.id,
        status: OrderStatus.PLACED,
        deliveryAddress: confirmation.deliveryAddress,
        subtotal: confirmation.subtotal,
        deliveryFee: confirmation.deliveryFee,
        totalAmount: confirmation.totalAmount,
        etaMinutes: confirmation.etaMinutes,
        statusHistory: [
          {
            status: OrderStatus.PLACED,
            timestamp: now,
            message: "Order placed and sent to restaurant.",
          },
        ],
        items: {
          create: cartView.items.map((item) => ({
            dishId: item.dish_id,
            dishName: item.name,
            unitPrice: item.unit_price,
            quantity: item.quantity,
          })),
        },
      },
      include: { items: true, restaurant: true },
    });
  });

  await clearCart(user);
  startOrderSimulation(order.id, user.id);

  return {
    order_id: order.id,
    status: order.status,
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city,
    },
    items: order.items.map((i) => ({
      dish_id: i.dishId,
      name: i.dishName,
      unit_price: i.unitPrice,
      quantity: i.quantity,
    })),
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    total_amount: order.totalAmount,
    eta_minutes: order.etaMinutes,
    delivery_address: order.deliveryAddress,
    created_at: order.createdAt.toISOString(),
  };
}

export async function trackOrder(user: User, orderId: string) {
  if (!orderId || typeof orderId !== "string") {
    throw new GuardrailError("INVALID_INPUT", "order_id is required.", 400);
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId.trim() },
    include: { items: true, restaurant: true },
  });

  if (!order || order.userId !== user.id) {
    throw new GuardrailError(
      "ORDER_NOT_FOUND",
      `Order "${orderId}" was not found for your account.`,
      404
    );
  }

  return {
    order_id: order.id,
    status: order.status,
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city,
    },
    items: order.items.map((i) => ({
      dish_id: i.dishId,
      name: i.dishName,
      unit_price: i.unitPrice,
      quantity: i.quantity,
    })),
    total_amount: order.totalAmount,
    eta_minutes: order.status === OrderStatus.DELIVERED ? 0 : order.etaMinutes,
    delivery_address: order.deliveryAddress,
    status_history: order.statusHistory,
    created_at: order.createdAt.toISOString(),
    updated_at: order.updatedAt.toISOString(),
  };
}

export async function cancelOrder(user: User, orderId: string, reason?: string) {
  if (!orderId || typeof orderId !== "string") {
    throw new GuardrailError("INVALID_INPUT", "order_id is required.", 400);
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId.trim() },
  });

  if (!order || order.userId !== user.id) {
    throw new GuardrailError(
      "ORDER_NOT_FOUND",
      `Order "${orderId}" was not found for your account.`,
      404
    );
  }

  if (order.status === OrderStatus.CANCELLED) {
    return {
      order_id: order.id,
      status: OrderStatus.CANCELLED,
      message: "Order was already cancelled.",
    };
  }

  if (order.status !== OrderStatus.PLACED && order.status !== OrderStatus.ACCEPTED) {
    throw new GuardrailError(
      "CANNOT_CANCEL_IN_PROGRESS",
      `Order ${order.id} is already ${order.status} and can no longer be cancelled.`,
      409,
      { status: order.status }
    );
  }

  stopOrderSimulation(order.id);
  const now = new Date().toISOString();
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const updatedHistory = [
    ...history,
    {
      status: OrderStatus.CANCELLED,
      timestamp: now,
      message: reason ? `Cancelled by user: ${reason}` : "Cancelled by user.",
    },
  ];

  await prisma.order.update({
    where: { id: order.id },
    data: {
      status: OrderStatus.CANCELLED,
      cancelReason: reason || "User requested cancellation",
      statusHistory: updatedHistory,
    },
  });

  orderEvents.emit(`order:${order.id}`, {
    orderId: order.id,
    userId: user.id,
    status: OrderStatus.CANCELLED,
    timestamp: now,
    message: "Order cancelled.",
  });

  return {
    order_id: order.id,
    status: OrderStatus.CANCELLED,
    reason: reason || "User requested cancellation",
    message: `Order ${order.id} has been cancelled.`,
  };
}

/**
 * Returns recent orders for the user (powers G2 preference memory).
 */
export async function getUserOrderHistory(user: User, limit = 5) {
  const orders = await prisma.order.findMany({
    where: { userId: user.id, status: { not: OrderStatus.CANCELLED } },
    include: { restaurant: true, items: true },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return orders.map((o) => ({
    order_id: o.id,
    restaurant_id: o.restaurantId,
    restaurant_name: o.restaurant.name,
    status: o.status,
    total_amount: o.totalAmount,
    items: o.items.map((i) => ({ dish_id: i.dishId, name: i.dishName, quantity: i.quantity })),
    created_at: o.createdAt.toISOString(),
  }));
}
