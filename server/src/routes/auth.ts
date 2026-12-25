import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { resolveCityDefault } from "../config.js";
import { normalizeAllergenList, normalizeDiet } from "../guardrails/index.js";
import {
  AuthenticatedRequest,
  requireAuth,
  signAuthToken,
} from "../middleware/auth.js";

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1).max(100),
  city: z.string().optional(),
  address: z.string().optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.coerce.number().int().positive().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const profileUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  city: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.coerce.number().int().positive().optional(),
});

function serializeUser(u: {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string[];
  budget: number;
}) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    city: u.city,
    address: u.address,
    lat: u.lat,
    lng: u.lng,
    diet: u.diet,
    allergens: u.allergens,
    budget: u.budget,
  };
}

authRouter.post("/auth/signup", async (req, res) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error_code: "INVALID_INPUT", error: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ ok: false, error_code: "EMAIL_EXISTS", message: "An account with this email already exists." });
      return;
    }

    const cityDefaults = resolveCityDefault(parsed.data.city);
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name: parsed.data.name.trim(),
        city: cityDefaults.city,
        address: parsed.data.address?.trim() || cityDefaults.address,
        lat: cityDefaults.lat,
        lng: cityDefaults.lng,
        diet: normalizeDiet(parsed.data.diet),
        allergens: normalizeAllergenList(parsed.data.allergens),
        budget: parsed.data.budget ?? 500,
      },
    });

    const token = signAuthToken(user);
    res.status(201).json({ ok: true, token, user: serializeUser(user) });
  } catch (err) {
    console.error("Signup error:", err);
    res.status(500).json({ ok: false, error_code: "INTERNAL_ERROR", message: "Failed to create account." });
  }
});

authRouter.post("/auth/login", async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error_code: "INVALID_INPUT", error: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      res.status(401).json({ ok: false, error_code: "INVALID_CREDENTIALS", message: "Invalid email or password." });
      return;
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ ok: false, error_code: "INVALID_CREDENTIALS", message: "Invalid email or password." });
      return;
    }

    const token = signAuthToken(user);
    res.json({ ok: true, token, user: serializeUser(user) });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ ok: false, error_code: "INTERNAL_ERROR", message: "Login failed." });
  }
});

authRouter.get("/auth/me", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ ok: true, user: serializeUser(req.user!) });
});

authRouter.get("/profile", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ ok: true, user: serializeUser(req.user!) });
});

authRouter.patch("/profile", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error_code: "INVALID_INPUT", error: parsed.error.flatten() });
      return;
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name.trim();
    if (parsed.data.address !== undefined) updates.address = parsed.data.address.trim();
    if (parsed.data.diet !== undefined) updates.diet = normalizeDiet(parsed.data.diet);
    if (parsed.data.allergens !== undefined) {
      updates.allergens = normalizeAllergenList(parsed.data.allergens);
    }
    if (parsed.data.budget !== undefined) updates.budget = parsed.data.budget;
    if (parsed.data.city !== undefined) {
      const cityDefaults = resolveCityDefault(parsed.data.city);
      updates.city = cityDefaults.city;
      updates.lat = cityDefaults.lat;
      updates.lng = cityDefaults.lng;
      if (parsed.data.address === undefined) {
        updates.address = cityDefaults.address;
      }
    }

    const updated = await prisma.user.update({
      where: { id: req.user!.id },
      data: updates,
    });

    res.json({ ok: true, user: serializeUser(updated) });
  } catch (err) {
    console.error("Profile update error:", err);
    res.status(500).json({ ok: false, error_code: "INTERNAL_ERROR", message: "Failed to update profile." });
  }
});
