"use client";

import type { Citation } from "@/lib/api";

const norm = (s: string) => s.toLowerCase().replace(/\s*\|\s*/g, " ").replace(/\s+/g, " ");

/** Show the excerpt with the verified quote highlighted, so the user can check the answer. */
function Highlighted({ text, quote }: { text: string; quote: string }) {
  // Find the quote ignoring whitespace/pipe differences by mapping normalized positions back.
  const map: number[] = [];
  let normText = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const isSpace = /\s|\|/.test(ch);
    if (isSpace) {
      if (normText.endsWith(" ") || normText.length === 0) continue;
      normText += " ";
    } else normText += ch.toLowerCase();
    map.push(i);
  }
  const q = norm(quote).replace(/^["“'\s]+|["”'.\s]+$/g, "");
  const at = q ? normText.indexOf(q) : -1;
  if (at < 0) return <p className="whitespace-pre-wrap text-sm leading-relaxed">{text}</p>;
  const start = map[at];
  const end = map[at + q.length - 1] + 1;
  return (
    <p className="whitespace-pre-wrap text-sm leading-relaxed">
      {text.slice(0, start)}
      <mark className="rounded bg-yellow-200/80 px-0.5">{text.slice(start, end)}</mark>
      {text.slice(end)}
    </p>
  );
}

export function SourcePanel({ citation, onClose }: { citation: Citation; onClose: () => void }) {
  return (
    <aside className="flex h-full w-full flex-col border-l border-paper-line bg-white lg:w-[420px]">
      <div className="flex items-start justify-between gap-2 border-b border-paper-line p-4">
        <div className="min-w-0">
          <p className="label mb-0">Source {citation.n}</p>
          <h3 className="truncate font-medium" title={citation.docName}>{citation.docName}</h3>
          <p className="text-xs text-ink-faint">
            {citation.page ? `Page ${citation.page} · ` : ""}version {citation.version}
          </p>
        </div>
        <button className="btn-ghost px-2 py-1" onClick={onClose} aria-label="Close source">✕</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="label">Quoted passage</p>
        <blockquote className="mb-6 border-l-2 border-yellow-400 pl-3 font-serif text-[15px] italic">“{citation.quote}”</blockquote>
        <p className="label">In context</p>
        <div className="rounded-md bg-paper p-3 font-mono text-[12.5px]">
          <Highlighted text={citation.snippet} quote={citation.quote} />
        </div>
        <p className="mt-4 text-xs text-ink-faint">
          Table cells are shown separated by “|”. The quoted passage was checked word-for-word against this excerpt before the answer was shown.
        </p>
      </div>
    </aside>
  );
}
