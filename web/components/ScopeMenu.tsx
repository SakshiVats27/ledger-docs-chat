"use client";

import { useEffect, useRef, useState } from "react";
import type { Doc } from "@/lib/api";
import { Icon } from "./Icon";

/** Which documents the next question searches. Default: all ready documents. */
export function ScopeMenu({
  docs,
  excluded,
  setExcluded,
}: {
  docs: Doc[];
  excluded: Set<number>;
  setExcluded: (s: Set<number>) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const ready = docs.filter((d) => d.status === "ready");
  const included = ready.filter((d) => !excluded.has(d.id));

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!ready.length) return null;
  const label =
    included.length === ready.length
      ? `All documents (${ready.length})`
      : included.length === 1
        ? included[0].name
        : `${included.length} of ${ready.length} documents`;

  const toggle = (id: number) => {
    const next = new Set(excluded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExcluded(next);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`btn max-w-[16rem] border px-3 py-1.5 ${
          included.length < ready.length ? "border-mark-strong bg-mark-soft text-ink" : "border-line bg-white text-ink"
        }`}
        title="Choose which documents to search"
      >
        <Icon name="search" className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{label}</span>
        <Icon name="chevronDown" className="h-3.5 w-3.5 shrink-0" />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-72 animate-rise rounded-xl border border-line bg-white p-2 shadow-lift">
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="section-title">Search in</span>
            <button className="text-xs font-medium text-ink-500 hover:text-ink" onClick={() => setExcluded(new Set())}>
              Select all
            </button>
          </div>
          <ul className="max-h-72 overflow-y-auto">
            {ready.map((d) => (
              <li key={d.id}>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-canvas">
                  <input type="checkbox" className="h-4 w-4 accent-ink" checked={!excluded.has(d.id)} onChange={() => toggle(d.id)} />
                  <span className="min-w-0 flex-1 truncate" title={d.name}>{d.name}</span>
                  <button
                    className="shrink-0 rounded px-1.5 py-0.5 text-xs text-ink-500 hover:bg-mark-soft hover:text-ink"
                    onClick={(e) => {
                      e.preventDefault();
                      setExcluded(new Set(ready.filter((x) => x.id !== d.id).map((x) => x.id)));
                    }}
                  >
                    Only
                  </button>
                </label>
              </li>
            ))}
          </ul>
          {included.length === 0 && <p className="px-2 py-1.5 text-xs text-danger">Choose at least one document.</p>}
        </div>
      )}
    </div>
  );
}
