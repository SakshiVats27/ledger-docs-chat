import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { db } from "../db.js";

export const COOKIE_NAME = "vl_session";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: number;
    }
  }
}

export function setSession(res: Response, userId: number) {
  const row = db.prepare("SELECT session_version FROM users WHERE id = ?").get(userId) as { session_version: number };
  const token = jwt.sign({ sub: String(userId), ver: row.session_version }, config.jwtSecret, { expiresIn: "7d" });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    maxAge: MAX_AGE_MS,
    path: "/",
  });
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE_NAME, { path: "/" });
}

/** Every data route goes through this; handlers then scope every query by req.userId. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: "Not signed in" });
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string; ver?: number };
    const userId = Number(payload.sub);
    const user = db.prepare("SELECT session_version FROM users WHERE id = ?").get(userId) as
      | { session_version: number }
      | undefined;
    if (!user) return res.status(401).json({ error: "Account no longer exists" });
    // Sessions issued before a password reset are no longer valid.
    if ((payload.ver ?? 0) !== user.session_version) return res.status(401).json({ error: "Session expired" });
    req.userId = userId;
    next();
  } catch {
    return res.status(401).json({ error: "Session expired" });
  }
}

/** Tiny fixed-window rate limiter (in memory; fine for a single instance). */
export function rateLimit(opts: { windowMs: number; max: number; key: (req: Request) => string }) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const k = opts.key(req);
    const now = Date.now();
    const entry = hits.get(k);
    if (!entry || entry.reset < now) {
      hits.set(k, { count: 1, reset: now + opts.windowMs });
      return next();
    }
    entry.count++;
    if (entry.count > opts.max) {
      res.setHeader("Retry-After", Math.ceil((entry.reset - now) / 1000));
      return res.status(429).json({ error: "Too many requests. Please slow down." });
    }
    next();
  };
}
