import { config } from "../config.js";

export interface BudgetEvaluation {
  userBudget: number;
  totalAmount: number;
  overBudget: boolean;
  budgetExcess: number;
  requiresHighValueReconfirm: boolean;
  warnings: string[];
}

export function computeDeliveryFee(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return subtotal >= config.freeDeliveryThresholdInr ? 0 : config.deliveryFeeInr;
}

/**
 * Evaluates both the user's personal budget and the mandatory ₹2,000
 * high-value double-confirmation guardrail (M5).
 */
export function evaluateBudget(subtotal: number, userBudget: number): BudgetEvaluation {
  const deliveryFee = computeDeliveryFee(subtotal);
  const totalAmount = subtotal + deliveryFee;
  const overBudget = userBudget > 0 && totalAmount > userBudget;
  const budgetExcess = overBudget ? totalAmount - userBudget : 0;
  const requiresHighValueReconfirm = totalAmount > config.highValueThresholdInr;

  const warnings: string[] = [];
  if (overBudget) {
    warnings.push(
      `Order total ₹${totalAmount} exceeds your budget of ₹${userBudget} by ₹${budgetExcess}.`
    );
  }
  if (requiresHighValueReconfirm) {
    warnings.push(
      `High-value order (₹${totalAmount} > ₹${config.highValueThresholdInr}): explicit second confirmation is required before placing the order.`
    );
  }

  return {
    userBudget,
    totalAmount,
    overBudget,
    budgetExcess,
    requiresHighValueReconfirm,
    warnings,
  };
}
