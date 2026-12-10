import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { config, REPO_ROOT } from "./config.js";
import "./db.js";
import { errorHandler } from "./lib/http.js";
import { authRouter } from "./routes/auth.js";
import { chatRouter } from "./routes/chat.js";
import { documentsRouter } from "./routes/documents.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(cors({ origin: config.webOrigin, credentials: true }));
app.use(express.json({ limit: "200kb" }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  if (req.path.startsWith("/api")) res.setHeader("Cache-Control", "no-store"); // private data: never cache API responses
  next();
});

// CSRF: the session cookie is SameSite=Lax and every mutating request must be JSON or
// multipart from our own origin (checked here), so a third-party form can't act as the user.
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  const sameOrigin = origin === `${req.protocol}://${req.get("host")}`; // website served by this server
  if (origin && origin !== config.webOrigin && !sameOrigin) return res.status(403).json({ error: "This request was blocked for security reasons. Please reload the page and try again." });
  next();
});

app.get("/api/health", (_req, res) => res.json({ ok: true, aiConfigured: !!config.openaiKey }));
app.use("/api/auth", authRouter);
app.use("/api/documents", documentsRouter);
app.use("/api/chat", chatRouter);
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

// Single-service mode: serve the exported website (web/out) from this server.
const site = join(REPO_ROOT, "web", "out");
if (existsSync(site)) {
  app.use(express.static(site, { extensions: ["html"], index: "index.html", maxAge: "1h" }));
  app.use((req, res) => {
    const notFound = join(site, "404.html");
    if (req.method === "GET" && existsSync(notFound)) return res.status(404).sendFile(notFound);
    res.status(404).json({ error: "Not found" });
  });
  console.log(`[web] serving website from ${site}`);
} else {
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
}
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`[api] listening on http://localhost:${config.port}`);
  if (!config.openaiKey) console.warn("[api] OPENAI_API_KEY is not set: uploads and chat will fail until it is.");
});
