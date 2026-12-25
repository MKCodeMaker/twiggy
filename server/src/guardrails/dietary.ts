export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";
export type DishVegType = "veg" | "egg" | "nonveg";

export interface DietCheckResult {
  allowed: boolean;
  reason?: string;
}

export function normalizeDiet(input?: string): DietType {
  if (!input) return "nonveg";
  const cleaned = input.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (cleaned === "jain") return "jain";
  if (cleaned === "veg" || cleaned === "vegetarian") return "veg";
  if (cleaned === "egg" || cleaned === "eggetarian") return "eggetarian";
  return "nonveg";
}

/**
 * Deterministic dietary guardrail enforced in code:
 * - jain: ONLY veg dishes that are explicitly jainFriendly === true
 * - veg: ONLY veg dishes
 * - eggetarian: veg or egg dishes (blocks nonveg)
 * - nonveg: all dishes allowed
 */
export function checkDietCompliance(
  userDiet: DietType,
  dish: { name: string; vegType: DishVegType; jainFriendly: boolean }
): DietCheckResult {
  if (userDiet === "jain") {
    if (dish.vegType !== "veg" || !dish.jainFriendly) {
      return {
        allowed: false,
        reason: `"${dish.name}" is not Jain-friendly (veg_type=${dish.vegType}, jain_friendly=${dish.jainFriendly}).`,
      };
    }
    return { allowed: true };
  }

  if (userDiet === "veg") {
    if (dish.vegType !== "veg") {
      return {
        allowed: false,
        reason: `"${dish.name}" is ${dish.vegType} and violates your vegetarian diet.`,
      };
    }
    return { allowed: true };
  }

  if (userDiet === "eggetarian") {
    if (dish.vegType === "nonveg") {
      return {
        allowed: false,
        reason: `"${dish.name}" is non-veg and violates your eggetarian diet.`,
      };
    }
    return { allowed: true };
  }

  return { allowed: true };
}
