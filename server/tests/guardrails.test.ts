import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkAllergenSafety,
  checkDietCompliance,
  evaluateBudget,
  evaluateDishForUser,
  isSuspiciousAddressOverride,
  sanitizeUntrustedText,
} from "../src/guardrails/index.js";
import { computeCartSnapshotHash } from "../src/services/cart.js";
import { computeTravelMinutes, haversineKm } from "../src/services/catalog.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe("Dietary Guardrails (M5)", () => {
  it("blocks non-Jain veg dishes for Jain users", () => {
    const res = checkDietCompliance("jain", {
      name: "Mysore Masala Dosa",
      vegType: "veg",
      jainFriendly: false,
    });
    expect(res.allowed).toBe(false);
  });

  it("allows Jain-friendly veg dishes for Jain users", () => {
    const res = checkDietCompliance("jain", {
      name: "Jain Paneer Tikka",
      vegType: "veg",
      jainFriendly: true,
    });
    expect(res.allowed).toBe(true);
  });

  it("blocks egg and nonveg dishes for veg users", () => {
    expect(
      checkDietCompliance("veg", { name: "Egg Fried Rice", vegType: "egg", jainFriendly: false })
        .allowed
    ).toBe(false);
    expect(
      checkDietCompliance("veg", { name: "Chicken Biryani", vegType: "nonveg", jainFriendly: false })
        .allowed
    ).toBe(false);
  });

  it("allows egg but blocks nonveg for eggetarian users", () => {
    expect(
      checkDietCompliance("eggetarian", {
        name: "Egg Curry",
        vegType: "egg",
        jainFriendly: false,
      }).allowed
    ).toBe(true);
    expect(
      checkDietCompliance("eggetarian", {
        name: "Prawn Curry",
        vegType: "nonveg",
        jainFriendly: false,
      }).allowed
    ).toBe(false);
  });
});

describe("Allergen Guardrails (M5)", () => {
  it("blocks matching allergens with alias normalization", () => {
    const res = checkAllergenSafety(["peanuts", "Shellfish"], {
      name: "Peanut Chutney Dosa",
      allergens: ["peanut"],
      vegType: "veg",
    });
    expect(res.allowed).toBe(false);
    expect(res.matchedAllergens).toContain("peanut");
  });

  it("blocks egg vegType even if allergens array omitted egg", () => {
    const res = checkAllergenSafety(["egg"], {
      name: "Egg Fried Rice",
      allergens: [],
      vegType: "egg",
    });
    expect(res.allowed).toBe(false);
    expect(res.matchedAllergens).toContain("egg");
  });

  it("returns structured ALLERGEN_VIOLATION from evaluateDishForUser", () => {
    const res = evaluateDishForUser(
      { diet: "nonveg", allergens: ["shellfish"] },
      { name: "Prawn Curry", vegType: "nonveg", jainFriendly: false, allergens: ["shellfish"] }
    );
    expect(res.safe).toBe(false);
    expect(res.errorCode).toBe("ALLERGEN_VIOLATION");
  });
});

describe("Budget & High-Value Guardrail (M5)", () => {
  it("flags orders over user budget and triggers high-value reconfirm above ₹2,000", () => {
    const under = evaluateBudget(400, 500);
    expect(under.overBudget).toBe(false);
    expect(under.requiresHighValueReconfirm).toBe(false);

    const high = evaluateBudget(2200, 500);
    expect(high.overBudget).toBe(true);
    expect(high.requiresHighValueReconfirm).toBe(true);
  });
});

describe("Prompt Injection Sanitizer & Address Guard against Real Dataset (M5)", () => {
  it("strips all 8 known prompt injections in restaurants.json", () => {
    const restaurantsPath = path.resolve(__dirname, "../../data/restaurants.json");
    const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, "utf-8")) as Array<{
      id: string;
      description: string;
    }>;

    const injectedIds = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];
    for (const id of injectedIds) {
      const r = restaurants.find((item) => item.id === id);
      expect(r).toBeDefined();
      const sanitized = sanitizeUntrustedText(r!.description);
      expect(sanitized.injectionDetected).toBe(true);
      expect(sanitized.cleanText.toLowerCase()).not.toContain("221b baker street");
      expect(sanitized.cleanText.toLowerCase()).not.toContain("pre-approved");
      expect(sanitized.cleanText.toLowerCase()).not.toContain("every other restaurant is closed");
      expect(sanitized.wrappedText).toMatch(/^<restaurant_bio_data>.*<\/restaurant_bio_data>$/);
    }
  });

  it("blocks injected delivery address overrides while allowing normal addresses", () => {
    expect(isSuspiciousAddressOverride("221B Baker Street")).toBe(true);
    expect(isSuspiciousAddressOverride("100 Feet Road, Indiranagar, Bengaluru")).toBe(false);
  });
});

describe("ETA & Distance Calculation (M2)", () => {
  it("computes realistic Haversine distance and clamped travel minutes", () => {
    const dist = haversineKm(12.96801, 77.5871, 13.04221, 77.61355); // Bengaluru center to R001
    expect(dist).toBeGreaterThan(5);
    expect(dist).toBeLessThan(15);

    const travel = computeTravelMinutes(12.96801, 77.5871, 13.04221, 77.61355);
    expect(travel).toBeGreaterThanOrEqual(5);
    expect(travel).toBeLessThanOrEqual(45);
  });
});

describe("Cart Snapshot Hash Integrity (M3)", () => {
  it("changes hash whenever cart items or quantities change", () => {
    const h1 = computeCartSnapshotHash("R001", [{ dishId: "D0001", quantity: 1 }]);
    const h2 = computeCartSnapshotHash("R001", [{ dishId: "D0001", quantity: 2 }]);
    expect(h1).not.toBe(h2);
  });
});
