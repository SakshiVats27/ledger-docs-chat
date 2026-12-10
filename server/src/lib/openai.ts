import { config } from "../config.js";

export class AIError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

// Messages shown to end users. Technical details are logged on the server only.
const UNAVAILABLE = "The assistant is temporarily unavailable. Please try again later.";
const BUSY = "The assistant is busy right now. Please wait a minute and try again.";

async function call<T>(path: string, body: unknown, attempt = 0): Promise<T> {
  if (!config.openaiKey) {
    console.error("[openai] OPENAI_API_KEY is not set. Add it to .env and restart.");
    throw new AIError(UNAVAILABLE, 503);
  }
  const res = await fetch(`${config.openaiBaseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.openaiKey}` },
    body: JSON.stringify(body),
  });
  if (res.ok) return (await res.json()) as T;

  const text = await res.text().catch(() => "");
  // Retry rate limits and transient server errors with backoff. Free tiers often limit
  // requests per minute and say how long to wait ("retryDelay": "17s" / Retry-After).
  const noCredit = /insufficient_quota|credit_balance|PerDay|per day/i.test(text);
  if ((res.status === 429 || res.status >= 500) && attempt < 4 && !noCredit) {
    const hinted =
      Number(res.headers.get("retry-after")) * 1000 ||
      Number(text.match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/)?.[1] ?? 0) * 1000;
    const wait = Math.min(hinted || 1000 * 2 ** attempt, 30000) + Math.random() * 500;
    console.warn(`[openai] ${path} ${res.status}, retrying in ${Math.round(wait / 1000)}s`);
    await new Promise((r) => setTimeout(r, wait));
    return call<T>(path, body, attempt + 1);
  }
  // Do not leak the provider's raw error (may include request details) to clients.
  console.error(`[openai] ${path} ${res.status}: ${text.slice(0, 500)}`);
  if (res.status === 401 || res.status === 403) throw new AIError(UNAVAILABLE, 503); // bad key: see log above
  if (/insufficient_quota|credit_balance|billing/i.test(text) && res.status !== 503) {
    throw new AIError(
      res.status === 429 && /free_tier|rate-limits/i.test(text)
        ? BUSY
        : UNAVAILABLE,
      503
    );
  }
  if (res.status === 429 || res.status >= 500) throw new AIError(BUSY, 503);
  throw new AIError(`Something went wrong while preparing the answer. Please try again. (code ${res.status})`);
}

/** Embeds texts in batches. Returns unit-normalised vectors so dot product = cosine. */
export async function embed(texts: string[]): Promise<Float32Array[]> {
  const out: Float32Array[] = [];
  const BATCH = config.embedBatch;
  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH).map((t) => t.slice(0, 24000));
    const data = await call<{ data: { embedding: number[]; index: number }[] }>("/embeddings", {
      model: config.embeddingModel,
      input: batch,
    });
    const sorted = data.data.sort((a, b) => a.index - b.index);
    for (const d of sorted) out.push(normalize(Float32Array.from(d.embedding)));
  }
  return out;
}

export function normalize(v: Float32Array): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  const n = Math.sqrt(s) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

let jsonModeSupported = true;

export async function chat(
  messages: ChatMessage[],
  opts: { temperature?: number; maxTokens?: number; json?: boolean } = {}
): Promise<string> {
  const useJsonMode = opts.json && jsonModeSupported;
  const body = {
    model: config.chatModel,
    messages,
    temperature: opts.temperature ?? 0,
    // Thinking models (e.g. Gemini) spend part of the budget on reasoning, so leave headroom.
    max_tokens: Math.max(opts.maxTokens ?? 900, config.minMaxTokens),
    ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
    ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
  };
  try {
    const data = await call<{ choices: { message: { content: string | null } }[] }>("/chat/completions", body);
    const text = data.choices[0]?.message?.content?.trim() ?? "";
    return opts.json ? extractJson(text) : text;
  } catch (e) {
    // Some OpenAI-compatible providers don't support JSON mode: retry once without it.
    if (useJsonMode && e instanceof AIError && e.message.includes("code 400")) {
      jsonModeSupported = false;
      console.warn("[openai] provider rejected response_format=json_object; falling back to prompt-only JSON");
      return chat(messages, opts);
    }
    throw e;
  }
}

/** Pull the JSON object out of a reply that may be wrapped in ```json fences or prose. */
export function extractJson(text: string): string {
  const unfenced = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (unfenced.startsWith("{")) return unfenced;
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  return start >= 0 && end > start ? unfenced.slice(start, end + 1) : unfenced;
}
