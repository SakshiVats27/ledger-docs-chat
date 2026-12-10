"use client";

import type { Citation } from "@/lib/api";

/** Renders an answer, turning [n] markers into clickable citation chips. */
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
    <div className="whitespace-pre-wrap leading-relaxed">
      {parts.map((p, i) => {
        const m = p.match(/^\[(\d+)\]$/);
        const c = m ? byN.get(Number(m[1])) : undefined;
        if (!c) return <span key={i}>{p}</span>;
        return (
          <button
            key={i}
            onClick={() => onCite(c)}
            title={`${c.docName}${c.page ? `, page ${c.page}` : ""}`}
            className={`mx-0.5 inline-flex h-5 min-w-5 -translate-y-0.5 items-center justify-center rounded px-1 align-middle text-[11px] font-semibold transition ${
              active === c.n ? "bg-ink text-white" : "bg-accent-soft text-accent hover:bg-accent hover:text-white"
            }`}
          >
            {c.n}
          </button>
        );
      })}
    </div>
  );
}
