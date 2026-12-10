// "" means same origin (production: Next forwards /api to the API server).
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export type User = { id: number; email: string };

export type DocSummary = { summary: string; topics: string[]; questions: string[] };

export type Doc = {
  id: number;
  name: string;
  currentVersion: number;
  processingVersion: number | null;
  status: "processing" | "ready" | "failed";
  error: string | null;
  pageCount: number | null;
  chunkCount: number;
  summary: DocSummary | null;
  warnings: string[];
  createdAt: string;
  updatedAt: string;
};

export type DocVersion = { version: number; filename: string; sizeBytes: number; status: string; uploadedAt: string };

export type Citation = {
  n: number;
  documentId: number;
  docName: string;
  version: number;
  page: number | null;
  quote: string;
  snippet: string;
};

export type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  grounded: boolean;
  redacted: boolean;
  outdated: boolean;
  createdAt: string;
  citations: Citation[];
};

export type Conversation = { id: number; title: string; createdAt: string };

export class ApiError extends Error {
  constructor(message: string, public status: number, public body: Record<string, unknown> = {}) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      credentials: "include",
      ...rest,
      headers: json !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch (e) {
    // Technical detail goes to the browser console for developers, not to the user.
    console.error(`[api] network error calling ${path}`, e);
    throw new ApiError("We couldn't connect to Ledger. Check your internet connection and try again in a moment.", 0);
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (res.status >= 500) console.error(`[api] ${res.status} from ${path}`, body);
    throw new ApiError(friendlyError(res.status, body.error), res.status, body);
  }
  return body as T;
}

/** The server already sends readable messages for expected errors; this covers the rest. */
function friendlyError(status: number, serverMessage: unknown): string {
  if (typeof serverMessage === "string" && serverMessage && status < 500) return serverMessage;
  if (status === 401) return "Please sign in again.";
  if (status === 413) return "This file is too large to upload.";
  if (status === 429) return "You're going a bit fast. Please wait a moment and try again.";
  if (status === 503 && typeof serverMessage === "string" && serverMessage) return serverMessage;
  return "Something went wrong on our side. Please try again.";
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
