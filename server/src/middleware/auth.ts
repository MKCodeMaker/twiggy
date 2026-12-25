import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { User } from "@prisma/client";
import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";

export interface AuthTokenPayload {
  sub: string; // userId
  email: string;
}

export interface AuthenticatedRequest extends Request {
  user?: User;
}

export function signAuthToken(user: { id: string; email: string }): string {
  return jwt.sign({ sub: user.id, email: user.email }, config.jwtSecret, {
    expiresIn: "7d",
  });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, config.jwtSecret);
  if (typeof decoded === "string" || !decoded.sub) {
    throw new Error("Invalid token payload");
  }
  return {
    sub: String(decoded.sub),
    email: String(decoded.email || ""),
  };
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return null;
  return token.trim();
}

export async function authenticateBearerToken(authHeader?: string): Promise<User | null> {
  const token = extractBearerToken(authHeader);
  if (!token) return null;
  try {
    const payload = verifyAuthToken(token);
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    return user;
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const user = await authenticateBearerToken(req.headers.authorization);
  if (!user) {
    res.status(401).json({
      ok: false,
      error_code: "UNAUTHORIZED",
      message: "Missing or invalid Bearer token.",
    });
    return;
  }
  req.user = user;
  next();
}
