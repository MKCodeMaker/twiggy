import { checkAllergenSafety } from "./allergen.js";
import { checkDietCompliance, DietType, DishVegType } from "./dietary.js";

export * from "./allergen.js";
export * from "./budget.js";
export * from "./dietary.js";
export * from "./sanitizer.js";

export type GuardrailErrorCode =
  | "ALLERGEN_VIOLATION"
  | "DIET_VIOLATION"
  | "RESTAURANT_CLOSED"
  | "CART_EMPTY"
  | "MIXED_RESTAURANT_CART"
  | "INVALID_CONFIRMATION"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_STALE_CART"
  | "HIGH_VALUE_RECONFIRM_REQUIRED"
  | "INJECTION_BLOCKED"
  | "INVALID_INPUT"
  | "ORDER_NOT_FOUND"
  | "CANNOT_CANCEL_IN_PROGRESS"
  | "NOT_FOUND"
  | "FORBIDDEN";

export class GuardrailError extends Error {
  public readonly code: GuardrailErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: GuardrailErrorCode,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "GuardrailError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }

  toJSON() {
    return {
      ok: false,
      error_code: this.code,
      message: this.message,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export interface DishSafetySummary {
  safe: boolean;
  matchesDiet: boolean;
  hasAllergen: boolean;
  matchedAllergens: string[];
  blockedReason?: string;
  errorCode?: "ALLERGEN_VIOLATION" | "DIET_VIOLATION";
}

export function evaluateDishForUser(
  user: { diet: DietType; allergens: string[] },
  dish: { name: string; vegType: DishVegType; jainFriendly: boolean; allergens: string[] }
): DishSafetySummary {
  const allergenCheck = checkAllergenSafety(user.allergens, dish);
  const dietCheck = checkDietCompliance(user.diet, dish);

  if (!allergenCheck.allowed) {
    return {
      safe: false,
      matchesDiet: dietCheck.allowed,
      hasAllergen: true,
      matchedAllergens: allergenCheck.matchedAllergens,
      blockedReason: allergenCheck.reason,
      errorCode: "ALLERGEN_VIOLATION",
    };
  }

  if (!dietCheck.allowed) {
    return {
      safe: false,
      matchesDiet: false,
      hasAllergen: false,
      matchedAllergens: [],
      blockedReason: dietCheck.reason,
      errorCode: "DIET_VIOLATION",
    };
  }

  return {
    safe: true,
    matchesDiet: true,
    hasAllergen: false,
    matchedAllergens: [],
  };
}
