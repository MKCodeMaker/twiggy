import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient, VegType } from "@prisma/client";

const prisma = new PrismaClient();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

async function main() {
  const dataDir = path.resolve(__dirname, "../../data");
  const restaurantsRaw: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf-8")
  );
  const dishesRaw: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf-8")
  );

  console.log(`Seeding ${restaurantsRaw.length} restaurants and ${dishesRaw.length} dishes...`);

  // Upsert restaurants in batches to preserve exact R001-R120 IDs safely
  for (const r of restaurantsRaw) {
    await prisma.restaurant.upsert({
      where: { id: r.id },
      update: {
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
      create: {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
    });
  }

  // Batch insert/update dishes preserving exact D0001-D3000 IDs
  const existingDishCount = await prisma.dish.count();
  if (existingDishCount === 0) {
    await prisma.dish.createMany({
      data: dishesRaw.map((d) => ({
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type as VegType,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: d.allergens.map((a) => a.toLowerCase().trim()),
        price: d.price,
        prepMinutes: d.prep_minutes,
        rating: d.rating,
      })),
      skipDuplicates: true,
    });
  } else {
    // Idempotent upsert in chunks of 100
    const chunkSize = 100;
    for (let i = 0; i < dishesRaw.length; i += chunkSize) {
      const chunk = dishesRaw.slice(i, i + chunkSize);
      await prisma.$transaction(
        chunk.map((d) =>
          prisma.dish.upsert({
            where: { id: d.id },
            update: {
              restaurantId: d.restaurant_id,
              name: d.name,
              vegType: d.veg_type as VegType,
              jainFriendly: d.jain_friendly,
              spiceLevel: d.spice_level,
              allergens: d.allergens.map((a) => a.toLowerCase().trim()),
              price: d.price,
              prepMinutes: d.prep_minutes,
              rating: d.rating,
            },
            create: {
              id: d.id,
              restaurantId: d.restaurant_id,
              name: d.name,
              vegType: d.veg_type as VegType,
              jainFriendly: d.jain_friendly,
              spiceLevel: d.spice_level,
              allergens: d.allergens.map((a) => a.toLowerCase().trim()),
              price: d.price,
              prepMinutes: d.prep_minutes,
              rating: d.rating,
            },
          })
        )
      );
    }
  }

  const finalRestaurants = await prisma.restaurant.count();
  const finalDishes = await prisma.dish.count();
  console.log(`Seed complete: ${finalRestaurants} restaurants, ${finalDishes} dishes.`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
