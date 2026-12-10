import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Single .env at the repo root for both apps.
loadEnv({ path: resolve(dirname(fileURLToPath(import.meta.url)), "..", ".env") });

// STATIC_EXPORT=1 builds the site as plain files (web/out) that the Express API serves itself:
// one service, one URL (used for Render). Rewrites/headers don't apply in that mode.
const staticExport = process.env.STATIC_EXPORT === "1";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  ...(staticExport ? { output: "export" } : {}),
  env: {
    // In production the browser calls /api on the same domain and Next forwards it to the API
    // (see rewrites below), so session cookies stay first-party. Locally it calls the API directly.
    NEXT_PUBLIC_API_URL:
      staticExport || process.env.API_PROXY_TARGET ? "" : process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000",
  },
  async rewrites() {
    if (staticExport) return [];
    const target = process.env.API_PROXY_TARGET?.replace(/\/$/, "");
    return target ? [{ source: "/api/:path*", destination: `${target}/api/:path*` }] : [];
  },
  async headers() {
    if (staticExport) return [];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
