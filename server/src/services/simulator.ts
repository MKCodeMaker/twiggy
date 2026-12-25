import { EventEmitter } from "node:events";
import { OrderStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export interface OrderStatusEvent {
  orderId: string;
  userId: string;
  status: OrderStatus;
  timestamp: string;
  message: string;
}

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(200);

const LIFECYCLE_STEPS: Array<{ status: OrderStatus; delayMs: number; message: string }> = [
  { status: OrderStatus.ACCEPTED, delayMs: 8_000, message: "Restaurant accepted your order." },
  { status: OrderStatus.PREPARING, delayMs: 15_000, message: "Chef is preparing your food." },
  {
    status: OrderStatus.OUT_FOR_DELIVERY,
    delayMs: 25_000,
    message: "Delivery partner picked up your order and is on the way.",
  },
  { status: OrderStatus.DELIVERED, delayMs: 35_000, message: "Order delivered. Enjoy your meal!" },
];

const activeTimers = new Map<string, NodeJS.Timeout[]>();

export function stopOrderSimulation(orderId: string): void {
  const timers = activeTimers.get(orderId);
  if (timers) {
    timers.forEach((t) => clearTimeout(t));
    activeTimers.delete(orderId);
  }
}

/**
 * Drives the realistic order lifecycle:
 * PLACED -> ACCEPTED (8s) -> PREPARING (15s) -> OUT_FOR_DELIVERY (25s) -> DELIVERED (35s)
 * Persists each transition to PostgreSQL and broadcasts via SSE.
 */
export function startOrderSimulation(orderId: string, userId: string): void {
  stopOrderSimulation(orderId);
  const timers: NodeJS.Timeout[] = [];

  for (const step of LIFECYCLE_STEPS) {
    const timer = setTimeout(async () => {
      try {
        const current = await prisma.order.findUnique({ where: { id: orderId } });
        if (
          !current ||
          current.status === OrderStatus.CANCELLED ||
          current.status === OrderStatus.DELIVERED
        ) {
          stopOrderSimulation(orderId);
          return;
        }

        const now = new Date().toISOString();
        const history = Array.isArray(current.statusHistory) ? current.statusHistory : [];
        const updatedHistory = [
          ...history,
          { status: step.status, timestamp: now, message: step.message },
        ];

        await prisma.order.update({
          where: { id: orderId },
          data: {
            status: step.status,
            statusHistory: updatedHistory,
          },
        });

        const payload: OrderStatusEvent = {
          orderId,
          userId,
          status: step.status,
          timestamp: now,
          message: step.message,
        };
        orderEvents.emit(`order:${orderId}`, payload);

        if (step.status === OrderStatus.DELIVERED) {
          activeTimers.delete(orderId);
        }
      } catch (err) {
        console.error(`Order simulator error for ${orderId}:`, err);
      }
    }, step.delayMs);

    timers.push(timer);
  }

  activeTimers.set(orderId, timers);
}
