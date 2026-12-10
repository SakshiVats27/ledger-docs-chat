import type { Retrieved } from "./retrieve.js";

export const NOT_FOUND =
  "I couldn't find an answer to that in your documents. Try rephrasing, or check that the right document is uploaded and finished processing.";

export type Citation = {
  n: number;
  documentId: number;
  docName: string;
  version: number;
  page: number | null;
  quote: string; // verified to appear in the excerpt
  snippet: string; // the full excerpt, for context
};

export type Answer = { content: string; grounded: boolean; citations: Citation[] };

/**
 * Gate 2: never trust the model's citations. Every quote must actually appear in the
 * excerpt it claims to come from; citations without a verified quote are removed, and an
 * answer with no verified citation is replaced by the refusal. Exported for tests.
 */
export function verifyAnswer(raw: string, results: Retrieved[]): Answer {
  let parsed: { found?: boolean; answer?: string; quotes?: { source?: number; quote?: string }[] };
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { content: NOT_FOUND, grounded: false, citations: [] };
  }
  if (!parsed.found || typeof parsed.answer !== "string" || !parsed.answer.trim()) {
    return { content: NOT_FOUND, grounded: false, citations: [] };
  }

  const verifiedQuote = new Map<number, string>();
  for (const q of parsed.quotes ?? []) {
    const n = Number(q.source);
    if (!Number.isInteger(n) || n < 1 || n > results.length || typeof q.quote !== "string") continue;
    if (verifiedQuote.has(n)) continue;
    if (quoteAppearsIn(q.quote, results[n - 1].text)) verifiedQuote.set(n, q.quote.trim());
  }

  // Renumber verified citations by first appearance; drop unverified markers.
  const renumber = new Map<number, number>();
  let answer = parsed.answer.replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (_m, list: string) => {
    const kept = list
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => verifiedQuote.has(n))
      .map((n) => {
        if (!renumber.has(n)) renumber.set(n, renumber.size + 1);
        return renumber.get(n)!;
      });
    return kept.length ? kept.map((k) => `[${k}]`).join("") : "";
  });
  answer = answer.replace(/[ \t]+([.,;:])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();

  if (renumber.size === 0) return { content: NOT_FOUND, grounded: false, citations: [] };

  const citations: Citation[] = [...renumber.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([orig, n]) => {
      const r = results[orig - 1];
      return {
        n,
        documentId: r.documentId,
        docName: r.docName,
        version: r.version,
        page: r.page,
        quote: verifiedQuote.get(orig)!,
        snippet: r.text,
      };
    });
  return { content: answer, grounded: true, citations };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s*\|\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function quoteAppearsIn(quote: string, text: string): boolean {
  const q = norm(quote).replace(/^["'.…]+|["'.…]+$/g, "");
  if (q.length < 4) return false;
  const t = norm(text);
  if (t.includes(q)) return true;
  // Tolerate tiny copy differences (ellipses, punctuation) but require nearly every word,
  // and every number, to be present.
  const words = q.split(/[^\p{L}\p{N}.%$]+/u).filter((w) => w.length > 0);
  if (words.length < 4) return false;
  const tWords = new Set(t.split(/[^\p{L}\p{N}.%$]+/u));
  const numbers = words.filter((w) => /\d/.test(w));
  if (numbers.some((n) => !tWords.has(n))) return false;
  const hit = words.filter((w) => tWords.has(w)).length;
  return hit / words.length >= 0.9;
}
