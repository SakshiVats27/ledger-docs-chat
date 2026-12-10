"use client";

import type { Citation } from "@/lib/api";
import { Icon } from "./Icon";

/** Map positions in a whitespace/pipe-normalised copy back to the original text. */
function locate(text: string, quote: string): [number, number] | null {
  const map: number[] = [];
  let norm = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s|\|/.test(ch)) {
      if (norm.endsWith(" ") || norm.length === 0) continue;
      norm += " ";
    } else norm += ch.toLowerCase();
    map.push(i);
  }
  const q = quote
    .toLowerCase()
    .replace(/\s*\|\s*/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^["“'\s]+|["”'.\s]+$/g, "");
  const at = q ? norm.indexOf(q) : -1;
  if (at < 0) return null;
  return [map[at], map[at + q.length - 1] + 1];
}

export function SourcePanel({
  citation,
  canFocus,
  onFocusDoc,
  onClose,
}: {
  citation: Citation;
  canFocus: boolean;
  onFocusDoc: (id: number) => void;
  onClose: () => void;
}) {
  const range = locate(citation.snippet, citation.quote);
  const text = citation.snippet;
  return (
    <aside
      className="fixed inset-0 z-40 flex animate-slideIn flex-col bg-white lg:static lg:z-auto lg:w-[440px] lg:shrink-0 lg:border-l lg:border-line"
      aria-label="Source passage"
    >
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="mt-0.5 flex h-7 min-w-7 items-center justify-center rounded-md bg-mark px-1.5 text-sm font-bold text-ink">
          {citation.n}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold" title={citation.docName}>{citation.docName}</h3>
          <p className="mt-0.5 text-xs text-ink-500">
            {citation.page ? `Page ${citation.page}, ` : ""}version {citation.version}
          </p>
        </div>
        <button className="btn-ghost -mr-2 px-2 py-1.5" onClick={onClose} aria-label="Close source">
          <Icon name="x" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-verified-soft px-2 py-0.5 text-xs font-medium text-verified">
          <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.4} />
          Quote checked against this passage
        </p>

        <div className="mt-4 rounded-xl border border-line bg-[#FCFCFA] p-5 shadow-sm">
          <p className="whitespace-pre-wrap font-serif text-[15px] leading-7 text-ink/75">
            {range ? (
              <>
                {text.slice(0, range[0])}
                <span key={citation.n + citation.quote} className="hl animate-sweep text-ink">
                  {text.slice(range[0], range[1])}
                </span>
                {text.slice(range[1])}
              </>
            ) : (
              text
            )}
          </p>
        </div>
        {!range && (
          <blockquote className="mt-4 border-l-2 border-mark-strong pl-3 font-serif italic">“{citation.quote}”</blockquote>
        )}
        <p className="mt-4 text-xs leading-relaxed text-ink-500">
          This is the excerpt of the document the answer was built from. Table cells appear separated by a vertical bar.
        </p>
      </div>

      {canFocus && (
        <div className="border-t border-line px-5 py-4">
          <button className="btn-outline w-full" onClick={() => onFocusDoc(citation.documentId)}>
            <Icon name="target" /> Ask only this document
          </button>
        </div>
      )}
    </aside>
  );
}
