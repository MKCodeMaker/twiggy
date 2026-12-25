export interface AllergenCheckResult {
  allowed: boolean;
  matchedAllergens: string[];
  reason?: string;
}

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  tree_nut: "tree_nut",
  nuts: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  egg: "egg",
  eggs: "egg",
  gluten: "gluten",
  wheat: "gluten",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
};

export function normalizeAllergen(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return ALLERGEN_ALIASES[key] || key.replace(/\s+/g, "_");
}

export function normalizeAllergenList(list?: string[]): string[] {
  if (!Array.isArray(list)) return [];
  return Array.from(new Set(list.filter(Boolean).map(normalizeAllergen)));
}

/**
 * Deterministic allergen guardrail enforced in code:
 * Blocks any dish whose allergens intersect with the user's allergen list.
 * Also treats dish.vegType === "egg" as containing "egg" allergen as a safety net.
 */
export function checkAllergenSafety(
  userAllergens: string[],
  dish: { name: string; allergens: string[]; vegType?: string }
): AllergenCheckResult {
  const normalizedUser = new Set(normalizeAllergenList(userAllergens));
  if (normalizedUser.size === 0) {
    return { allowed: true, matchedAllergens: [] };
  }

  const dishAllergens = new Set(normalizeAllergenList(dish.allergens));
  if (dish.vegType === "egg") {
    dishAllergens.add("egg");
  }

  const matched = Array.from(dishAllergens).filter((a) => normalizedUser.has(a));
  if (matched.length > 0) {
    return {
      allowed: false,
      matchedAllergens: matched,
      reason: `"${dish.name}" contains allergen(s) you must avoid: ${matched.join(", ")}.`,
    };
  }

  return { allowed: true, matchedAllergens: [] };
}
