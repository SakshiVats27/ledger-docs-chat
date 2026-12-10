// Creates .env from .env.example on first run and generates a JWT secret.
// Never overwrites an existing .env. Secrets stay out of git (.env is ignored).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env");
const examplePath = join(root, ".env.example");

if (!existsSync(envPath)) {
  const example = readFileSync(examplePath, "utf8");
  const secret = randomBytes(48).toString("hex");
  writeFileSync(envPath, example.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`));
  console.log("[setup] Created .env (with a random JWT_SECRET).");
}

const env = readFileSync(envPath, "utf8");
const key = env.match(/^OPENAI_API_KEY=(.*)$/m)?.[1]?.trim();
if (!key) {
  console.warn(
    "\n[setup] OPENAI_API_KEY is empty in .env. The app will start, but uploads and chat\n" +
      "        will fail until you add a key. Edit .env, then restart `npm run dev`.\n"
  );
}
