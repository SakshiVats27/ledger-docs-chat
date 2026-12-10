export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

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
  } catch {
    throw new ApiError("Can't reach the server. Is the API running on " + API_URL + "?", 0);
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(String(body.error || `Request failed (${res.status})`), res.status, body);
  return body as T;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
