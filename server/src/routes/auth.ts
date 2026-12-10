import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db.js";
import { clearSession, rateLimit, requireAuth, setSession } from "../lib/auth.js";
import { wrap } from "../lib/http.js";

export const authRouter = Router();

const creds = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, key: (req) => `auth:${req.ip}` });

authRouter.post(
  "/signup",
  authLimiter,
  wrap(async (req, res) => {
    const { email, password } = creds.parse(req.body);
    const exists = db.prepare("SELECT 1 FROM users WHERE email = ?").get(email);
    if (exists) return res.status(409).json({ error: "An account with this email already exists" });
    const hash = await bcrypt.hash(password, 12);
    const r = db.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(email, hash);
    setSession(res, Number(r.lastInsertRowid));
    res.status(201).json({ user: { id: Number(r.lastInsertRowid), email } });
  })
);

// Same cost whether or not the email exists, so login timing doesn't reveal accounts.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

authRouter.post(
  "/login",
  authLimiter,
  wrap(async (req, res) => {
    const { email, password } = creds.parse(req.body);
    const user = db.prepare("SELECT id, email, password_hash FROM users WHERE email = ?").get(email) as
      | { id: number; email: string; password_hash: string }
      | undefined;
    const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) return res.status(401).json({ error: "Wrong email or password" });
    setSession(res, user.id);
    res.json({ user: { id: user.id, email: user.email } });
  })
);

authRouter.post("/logout", (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, (req, res) => {
  const user = db.prepare("SELECT id, email, created_at FROM users WHERE id = ?").get(req.userId);
  res.json({ user });
});

// Deleting the account deletes everything it owns (FK cascades + FTS cleanup).
authRouter.delete(
  "/account",
  requireAuth,
  wrap(async (req, res) => {
    const { password } = z.object({ password: z.string() }).parse(req.body);
    const user = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.userId) as { password_hash: string };
    if (!(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: "Wrong password" });
    db.transaction(() => {
      db.prepare("DELETE FROM chunks_fts WHERE user_id = ?").run(req.userId);
      db.prepare("DELETE FROM users WHERE id = ?").run(req.userId);
    })();
    clearSession(res);
    res.json({ ok: true });
  })
);
