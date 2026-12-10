import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Works from both src/ (tsx) and dist/ (compiled): both are one level below server/.
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
loadEnv({ path: resolve(REPO_ROOT, ".env") });

function num(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

const jwtSecret = process.env.JWT_SECRET?.trim();
if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error("JWT_SECRET is missing or too short. Run `npm run setup` from the repo root.");
}

export const config = {
  // Hosts like Railway/Render provide PORT.
  port: num("API_PORT", num("PORT", 4000)),
  webOrigin: process.env.WEB_ORIGIN || "http://localhost:3000",
  jwtSecret,
  openaiKey: process.env.OPENAI_API_KEY?.trim() || "",
  openaiBaseUrl: (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
  chatModel: process.env.CHAT_MODEL || "gpt-4o-mini",
  embeddingModel: process.env.EMBEDDING_MODEL || "text-embedding-3-small",
  databasePath: resolve(REPO_ROOT, process.env.DATABASE_PATH || "data/app.db"),
  minSimilarity: Number(process.env.MIN_SIMILARITY ?? 0.3),
  topK: num("TOP_K", 8),
  maxUploadBytes: num("MAX_UPLOAD_MB", 25) * 1024 * 1024,
  maxPages: num("MAX_PAGES", 600),
  reasoningEffort: process.env.REASONING_EFFORT?.trim() || "",
  minMaxTokens: num("MIN_MAX_TOKENS", 1),
  embedBatch: num("EMBED_BATCH", 96),
  isProd: process.env.NODE_ENV === "production",
  // Password reset emails. Without SMTP_HOST, reset links are printed in the API console (dev only).
  smtp: {
    host: process.env.SMTP_HOST?.trim() || "",
    port: num("SMTP_PORT", 587),
    user: process.env.SMTP_USER?.trim() || "",
    pass: process.env.SMTP_PASS?.trim() || "",
    from: process.env.MAIL_FROM?.trim() || "Ledger <no-reply@localhost>",
  },
};
