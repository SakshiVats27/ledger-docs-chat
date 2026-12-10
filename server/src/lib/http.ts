import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError } from "zod";
import { config } from "../config.js";
import { AIError } from "./openai.js";

/** Lets async handlers throw; errors go to the error middleware. */
export const wrap =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: err.issues[0]?.message ?? "Invalid request" });
  }
  if (err instanceof AIError) return res.status(err.status).json({ error: err.message });
  const e = err as { code?: string; message?: string };
  if (e?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: `This file is too large. The limit is ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB.` });
  }
  console.error("[error]", err);
  res.status(500).json({ error: "Something went wrong on our side. Please try again." });
}

export function idParam(v: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new ZodError([{ code: "custom", message: "Invalid id", path: ["id"] }]);
  return n;
}
