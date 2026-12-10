"use client";

import type { Citation } from "@/lib/api";

/** Renders an answer, turning [n] markers into highlighter-yellow citation chips. */
export function AnswerText({
  text,
  citations,
  active,
  onCite,
}: {
  text: string;
  citations: Citation[];
  active?: number | null;
  onCite: (c: Citation) => void;
}) {
  const byN = new Map(citations.map((c) => [c.n, c]));
  const parts = text.split(/(\[\d+\])/g);
  return (
    <div className="whitespace-pre-wrap text-[15px] leading-7">
      {parts.map((p, i) => {
        const m = p.match(/^\[(\d+)\]$/);
        const c = m ? byN.get(Number(m[1])) : undefined;
        if (!c) return <span key={i}>{p}</span>;
        return (
          <button
            key={i}
            onClick={() => onCite(c)}
            aria-pressed={active === c.n}
            title={`See the passage: ${c.docName}${c.page ? `, page ${c.page}` : ""}`}
            className={`mx-0.5 inline-flex h-5 min-w-5 -translate-y-px items-center justify-center rounded px-1 align-middle text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
              active === c.n ? "bg-ink text-mark" : "bg-mark text-ink hover:bg-mark-strong"
            }`}
          >
            {c.n}
          </button>
        );
      })}
    </div>
  );
}

/** Plain-text version of an answer for copying (citation markers become "[n]" footnotes). */
export function answerToClipboard(text: string, citations: Citation[]) {
  const notes = citations.map((c) => `[${c.n}] ${c.docName}${c.page ? `, page ${c.page}` : ""}: "${c.quote}"`);
  return notes.length ? `${text}\n\nSources:\n${notes.join("\n")}` : text;
}
