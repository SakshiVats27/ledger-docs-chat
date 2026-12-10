import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { checkpoint, db } from "../db.js";
import { clearSession, rateLimit, requireAuth, setSession } from "../lib/auth.js";
import { wrap } from "../lib/http.js";
import { sendPasswordResetEmail } from "../lib/mailer.js";
import { config } from "../config.js";

export const authRouter = Router();

const creds = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

// Keyed by IP + email: behind a proxy many users can share one IP, so IP alone could lock everyone out.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  key: (req) => `auth:${req.ip}:${String(req.body?.email ?? "").toLowerCase().slice(0, 254)}`,
});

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

// ---------------------------------------------------------------- password reset

const RESET_TTL_MS = 30 * 60 * 1000;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const resetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, key: (req) => `reset:${req.ip}` });

/**
 * Always answers the same way, whether or not the email has an account, so this endpoint
 * can't be used to find out who is signed up.
 */
authRouter.post(
  "/forgot-password",
  resetLimiter,
  wrap(async (req, res) => {
    const { email } = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email").max(254) }).parse(req.body);
    const user = db.prepare("SELECT id, email FROM users WHERE email = ?").get(email) as { id: number; email: string } | undefined;
    if (user) {
      const token = randomBytes(32).toString("base64url");
      db.transaction(() => {
        // Only the newest link works.
        db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(user.id);
        db.prepare("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)").run(
          user.id,
          sha256(token),
          Date.now() + RESET_TTL_MS
        );
      })();
      const link = `${config.webOrigin}/reset-password?token=${encodeURIComponent(token)}`;
      // Not awaited: response time must not reveal whether the account exists.
      void sendPasswordResetEmail(user.email, link).catch((e) => console.error("[mail] send failed", e));
    }
    res.json({ ok: true, message: "If an account exists for that email, we've sent a link to reset the password." });
  })
);

authRouter.post(
  "/reset-password",
  resetLimiter,
  wrap(async (req, res) => {
    const { token, password } = z
      .object({
        token: z.string().min(20).max(200),
        password: z.string().min(8, "Password must be at least 8 characters").max(200),
      })
      .parse(req.body);
    const row = db
      .prepare("SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?")
      .get(sha256(token)) as { id: number; user_id: number; expires_at: number; used_at: number | null } | undefined;
    if (!row || row.used_at || row.expires_at < Date.now()) {
      return res.status(400).json({ error: "This reset link is invalid or has expired. Request a new one." });
    }
    const hash = await bcrypt.hash(password, 12);
    db.transaction(() => {
      // New password + bump session_version: every existing session (e.g. an attacker's) is signed out.
      db.prepare("UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?").run(hash, row.user_id);
      db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(row.user_id);
    })();
    setSession(res, row.user_id);
    res.json({ ok: true });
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
    checkpoint();
    clearSession(res);
    res.json({ ok: true });
  })
);
