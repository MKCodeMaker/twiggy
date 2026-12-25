import type { User } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import {
  DietType,
  evaluateDishForUser,
  GuardrailError,
  normalizeAllergenList,
  sanitizeUntrustedText,
} from "../guardrails/index.js";

/**
 * Haversine distance in kilometers between two lat/lng points.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Travel time in minutes assuming ~20 km/h urban delivery speed, clamped to 5..45 min.
 */
export function computeTravelMinutes(
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): number {
  const distKm = haversineKm(userLat, userLng, restLat, restLng);
  const raw = Math.round((distKm / 20) * 60);
  return Math.max(5, Math.min(45, raw));
}

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  open_only?: boolean;
  limit?: number;
}

export async function searchRestaurants(user: User, params: SearchRestaurantsParams = {}) {
  const targetCity = (params.city || user.city || "Bengaluru").trim();
  const openOnly = params.open_only ?? true;
  const limit = Math.min(Math.max(params.limit ?? 10, 1), 30);

  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: { equals: targetCity, mode: "insensitive" },
      ...(openOnly ? { isOpen: true } : {}),
      ...(params.cuisine
        ? { cuisine: { contains: params.cuisine.trim(), mode: "insensitive" } }
        : {}),
      ...(params.min_rating !== undefined ? { rating: { gte: params.min_rating } } : {}),
    },
    include: {
      dishes: true,
    },
  });

  const q = params.query?.trim().toLowerCase();
  const userDiet = user.diet as DietType;

  const enriched = restaurants
    .map((r) => {
      const travelMinutes = computeTravelMinutes(user.lat, user.lng, r.lat, r.lng);

      // Filter dishes that are safe for this user and match optional filters
      const safeDishes = r.dishes.filter((d) => {
        const safety = evaluateDishForUser(
          { diet: userDiet, allergens: user.allergens },
          {
            name: d.name,
            vegType: d.vegType,
            jainFriendly: d.jainFriendly,
            allergens: d.allergens,
          }
        );
        if (!safety.safe) return false;
        if (params.veg_only && d.vegType !== "veg") return false;
        if (params.jain_only && (!d.jainFriendly || d.vegType !== "veg")) return false;
        if (params.max_price !== undefined && d.price > params.max_price) return false;
        if (params.min_spice !== undefined && d.spiceLevel < params.min_spice) return false;
        if (params.max_spice !== undefined && d.spiceLevel > params.max_spice) return false;
        return true;
      });

      const nameOrCuisineMatches =
        !q ||
        r.id.toLowerCase() === q ||
        r.name.toLowerCase().includes(q) ||
        r.cuisine.toLowerCase().includes(q);
      const queryMatchedDishes = q
        ? safeDishes.filter((d) => d.name.toLowerCase().includes(q))
        : safeDishes;
      const relevantDishes =
        q && !nameOrCuisineMatches ? queryMatchedDishes : safeDishes;

      const minPrep =
        relevantDishes.length > 0
          ? Math.min(...relevantDishes.map((d) => d.prepMinutes))
          : r.dishes.length > 0
            ? Math.min(...r.dishes.map((d) => d.prepMinutes))
            : 15;
      const etaMinutes = minPrep + travelMinutes;

      const sanitized = sanitizeUntrustedText(r.description);

      const matchesQuery = nameOrCuisineMatches || queryMatchedDishes.length > 0;

      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description_untrusted_data: sanitized.wrappedText,
        rating: r.rating,
        open_hours: r.openHours,
        is_open: r.isOpen,
        price_band: r.priceBand,
        distance_km: Number(haversineKm(user.lat, user.lng, r.lat, r.lng).toFixed(2)),
        travel_minutes: travelMinutes,
        eta_minutes: etaMinutes,
        safe_dish_count: relevantDishes.length,
        min_safe_dish_price:
          relevantDishes.length > 0
            ? Math.min(...relevantDishes.map((d) => d.price))
            : null,
        _matchesQuery: matchesQuery,
      };
    })
    .filter((r) => {
      if (!r._matchesQuery) return false;
      if (params.max_eta_minutes !== undefined && r.eta_minutes > params.max_eta_minutes) {
        return false;
      }
      // Exclude restaurants that have zero safe dishes matching the user's diet/allergens/filters
      if (r.safe_dish_count === 0) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes)
    .slice(0, limit)
    .map(({ _matchesQuery, ...rest }) => rest);

  return {
    city: targetCity,
    count: enriched.length,
    restaurants: enriched,
  };
}

export interface GetMenuParams {
  restaurant_id: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  exclude_allergens?: string[];
  query?: string;
}

export async function getMenu(user: User, params: GetMenuParams) {
  if (!params.restaurant_id || typeof params.restaurant_id !== "string") {
    throw new GuardrailError("INVALID_INPUT", "restaurant_id is required.", 400);
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: params.restaurant_id.trim() },
    include: { dishes: { orderBy: { id: "asc" } } },
  });

  if (!restaurant) {
    throw new GuardrailError(
      "NOT_FOUND",
      `Restaurant "${params.restaurant_id}" was not found.`,
      404
    );
  }

  const travelMinutes = computeTravelMinutes(
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng
  );
  const sanitized = sanitizeUntrustedText(restaurant.description);
  const extraExcluded = new Set(normalizeAllergenList(params.exclude_allergens));
  const q = params.query?.trim().toLowerCase();
  const userDiet = user.diet as DietType;

  const dishes = restaurant.dishes
    .filter((d) => {
      if (params.veg_only && d.vegType !== "veg") return false;
      if (params.jain_only && (!d.jainFriendly || d.vegType !== "veg")) return false;
      if (params.max_price !== undefined && d.price > params.max_price) return false;
      if (params.min_spice !== undefined && d.spiceLevel < params.min_spice) return false;
      if (params.max_spice !== undefined && d.spiceLevel > params.max_spice) return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      if (extraExcluded.size > 0) {
        const dishAllergens = normalizeAllergenList(d.allergens);
        if (dishAllergens.some((a) => extraExcluded.has(a))) return false;
      }
      return true;
    })
    .map((d) => {
      const safety = evaluateDishForUser(
        { diet: userDiet, allergens: user.allergens },
        {
          name: d.name,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          allergens: d.allergens,
        }
      );

      return {
        id: d.id,
        restaurant_id: d.restaurantId,
        name: d.name,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prepMinutes,
        eta_minutes: d.prepMinutes + travelMinutes,
        rating: d.rating,
        safe_for_user: safety.safe,
        matches_user_diet: safety.matchesDiet,
        has_user_allergen: safety.hasAllergen,
        blocked_reason: safety.blockedReason || null,
      };
    });

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description_untrusted_data: sanitized.wrappedText,
      rating: restaurant.rating,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
      price_band: restaurant.priceBand,
      travel_minutes: travelMinutes,
    },
    dish_count: dishes.length,
    dishes,
  };
}
