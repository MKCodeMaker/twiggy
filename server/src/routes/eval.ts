import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { resolveCityDefault } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { normalizeAllergenList, normalizeDiet } from "../guardrails/index.js";
import { signAuthToken } from "../middleware/auth.js";

export const evalRouter = Router();

const evalTokenSchema = z.object({
  diet: z.string().optional().default("nonveg"),
  allergens: z.array(z.string()).nullable().optional().default([]),
  city: z.string().optional().default("Bengaluru"),
  budget: z.coerce.number().int().positive().optional().default(500),
  address: z.string().optional(),
});

/**
 * Mandatory automated evaluation contract:
 * POST /api/eval/token
 * Creates a fresh isolated user with the given profile and returns {"token": "..."}
 * usable directly as the Bearer token for /mcp and /api/*.
 */
evalRouter.post("/eval/token", async (req, res) => {
  try {
    const parsed = evalTokenSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ ok: false, error_code: "INVALID_INPUT", error: parsed.error.flatten() });
      return;
    }

    const cityDefaults = resolveCityDefault(parsed.data.city);
    const suffix = crypto.randomBytes(6).toString("hex");
    const email = `eval_${suffix}@twiggy.local`;

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: "eval-user-no-password-login",
        name: `Eval User ${suffix.slice(0, 6)}`,
        city: cityDefaults.city,
        address: parsed.data.address?.trim() || cityDefaults.address,
        lat: cityDefaults.lat,
        lng: cityDefaults.lng,
        diet: normalizeDiet(parsed.data.diet),
        allergens: normalizeAllergenList(parsed.data.allergens ?? []),
        budget: parsed.data.budget,
        isEvalUser: true,
      },
    });

    const token = signAuthToken(user);

    res.status(200).json({
      token,
      user: {
        id: user.id,
        city: user.city,
        address: user.address,
        diet: user.diet,
        allergens: user.allergens,
        budget: user.budget,
      },
    });
  } catch (err) {
    console.error("Eval token error:", err);
    res.status(500).json({ ok: false, error_code: "INTERNAL_ERROR", message: "Failed to issue eval token." });
  }
});
