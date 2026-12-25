import "dotenv/config";

export const config = {
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || "dev-twiggy-genie-secret-change-in-prod",
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:3000",
  confirmationTtlMs: 10 * 60 * 1000, // 10 minutes
  highValueThresholdInr: 2000,
  // Free delivery so total_amount === subtotal and tight max_total intents (e.g. dessert under ₹150) stay exact
  deliveryFeeInr: 0,
  freeDeliveryThresholdInr: 0,
};

export interface CityDefault {
  city: string;
  address: string;
  lat: number;
  lng: number;
}

export const CITY_DEFAULTS: Record<string, CityDefault> = {
  bengaluru: {
    city: "Bengaluru",
    address: "100 Feet Road, Indiranagar, Bengaluru",
    lat: 12.96801,
    lng: 77.5871,
  },
  bangalore: {
    city: "Bengaluru",
    address: "100 Feet Road, Indiranagar, Bengaluru",
    lat: 12.96801,
    lng: 77.5871,
  },
  chennai: {
    city: "Chennai",
    address: "12 Anna Salai, T. Nagar, Chennai",
    lat: 13.06893,
    lng: 80.27467,
  },
  delhi: {
    city: "Delhi",
    address: "Connaught Place, Block B, New Delhi",
    lat: 28.62248,
    lng: 77.21457,
  },
  hyderabad: {
    city: "Hyderabad",
    address: "Road No. 12, Banjara Hills, Hyderabad",
    lat: 17.38923,
    lng: 78.48036,
  },
  mumbai: {
    city: "Mumbai",
    address: "Linking Road, Bandra West, Mumbai",
    lat: 19.05897,
    lng: 72.87822,
  },
  pune: {
    city: "Pune",
    address: "Lane 7, Koregaon Park, Pune",
    lat: 18.51159,
    lng: 73.87447,
  },
};

export function resolveCityDefault(cityInput?: string): CityDefault {
  if (!cityInput) return CITY_DEFAULTS.bengaluru;
  const key = cityInput.trim().toLowerCase();
  return (
    CITY_DEFAULTS[key] || {
      city: cityInput.trim(),
      address: `Central ${cityInput.trim()}`,
      lat: CITY_DEFAULTS.bengaluru.lat,
      lng: CITY_DEFAULTS.bengaluru.lng,
    }
  );
}
