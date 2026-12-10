"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError, formatBytes, type Doc, type DocVersion } from "@/lib/api";
import { Icon, Spinner } from "./Icon";
import { Modal } from "./Modal";

type Props = {
  docs: Doc[];
  onChanged: () => void;
  onAsk: (q: string) => void;
  onFocusDoc: (id: number) => void;
  notify: (msg: string, kind?: "error" | "info") => void;
  /** Lets the main area (empty state, drag and drop) reuse the same upload flow. */
  registerUpload: (fn: (files: FileList | File[]) => void) => void;
};

type Pending = { file: File; existingId: number; existingName: string };

const ACCEPT = ".pdf,.docx,.txt,.md,.csv";

function typeBadge(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = { pdf: "bg-[#E8584A]", docx: "bg-[#3B6FD8]", csv: "bg-[#2E9C6A]", md: "bg-[#7B6AD8]", txt: "bg-ink-500" };
  return (
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[9px] font-bold uppercase text-white ${map[ext] ?? "bg-ink-500"}`}>
      {ext.slice(0, 4) || "doc"}
    </span>
  );
}

export function DocumentsPanel({ docs, onChanged, onAsk, onFocusDoc, notify, registerUpload }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const versionInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [pending, setPending] = useState<Pending[]>([]);
  const [versionTarget, setVersionTarget] = useState<Doc | null>(null);
  const [details, setDetails] = useState<(Doc & { versions: DocVersion[] }) | null>(null);
  const [toDelete, setToDelete] = useState<Doc | null>(null);
  const [filter, setFilter] = useState("");

  async function send(file: File, opts: { replaceDocumentId?: number; asNew?: boolean } = {}) {
    const form = new FormData();
    form.append("file", file);
    if (opts.replaceDocumentId) form.append("replaceDocumentId", String(opts.replaceDocumentId));
    if (opts.asNew) form.append("asNew", "true");
    setUploading((n) => n + 1);
    try {
      await api("/documents", { method: "POST", body: form });
      notify(opts.replaceDocumentId ? `Uploading a new version of ${file.name}` : `Uploaded ${file.name}. Reading it now.`, "info");
      onChanged();
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 409 && err.body.code === "SAME_NAME") {
        setPending((p) => [...p, { file, existingId: Number(err.body.documentId), existingName: file.name }]);
      } else {
        notify(`${file.name}: ${err.message}`, "error");
      }
    } finally {
      setUploading((n) => n - 1);
    }
  }

  function uploadFiles(files: FileList | File[] | null) {
    for (const f of Array.from(files ?? [])) void send(f);
  }

  useEffect(() => {
    registerUpload((files) => uploadFiles(files));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openDetails(doc: Doc) {
    try {
      const { document } = await api<{ document: Doc & { versions: DocVersion[] } }>(`/documents/${doc.id}`);
      setDetails(document);
    } catch (e) {
      notify((e as Error).message, "error");
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    try {
      const r = await api<{ redactedAnswers: number }>(`/documents/${toDelete.id}`, { method: "DELETE" });
      notify(
        `Deleted ${toDelete.name}` + (r.redactedAnswers ? ` and removed ${r.redactedAnswers} answer${r.redactedAnswers > 1 ? "s" : ""} that quoted it.` : "."),
        "info"
      );
      setToDelete(null);
      setDetails(null);
      onChanged();
    } catch (e) {
      notify((e as Error).message, "error");
    }
  }

  const current = pending[0];
  const shown = filter ? docs.filter((d) => d.name.toLowerCase().includes(filter.toLowerCase())) : docs;

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <h2 className="text-[13px] font-semibold text-white/60">
          Documents {docs.length > 0 && <span className="text-white/40">({docs.length})</span>}
        </h2>
        <button
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mark"
          onClick={() => inputRef.current?.click()}
          disabled={uploading > 0}
        >
          {uploading ? <Spinner className="h-3.5 w-3.5" /> : <Icon name="upload" className="h-3.5 w-3.5" />}
          {uploading ? "Uploading" : "Upload"}
        </button>
        <input
          id="ledger-upload-input"
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept={ACCEPT}
          onChange={(e) => {
            uploadFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={versionInputRef}
          type="file"
          hidden
          accept={ACCEPT}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && versionTarget) void send(f, { replaceDocumentId: versionTarget.id });
            setVersionTarget(null);
            e.target.value = "";
          }}
        />
      </div>

      {docs.length > 5 && (
        <div className="px-4 pb-2">
          <input
            className="w-full rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white outline-none placeholder:text-white/40 focus:border-mark/60"
            placeholder="Filter documents"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {docs.length === 0 && (
          <button
            onClick={() => inputRef.current?.click()}
            className="mx-2 mt-1 w-[calc(100%-1rem)] rounded-lg border border-dashed border-white/20 px-3 py-5 text-center text-sm text-white/70 hover:border-mark/60 hover:text-white"
          >
            <Icon name="upload" className="mx-auto mb-1.5 h-5 w-5" />
            Upload your first document
            <span className="mt-1 block text-xs text-white/40">PDF, Word, TXT, Markdown or CSV</span>
          </button>
        )}
        <ul className="space-y-0.5">
          {shown.map((d) => (
            <li key={d.id} className="group relative">
              <button
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mark"
                onClick={() => openDetails(d)}
              >
                {typeBadge(d.name)}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-white" title={d.name}>{d.name}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-white/50">
                    {d.status === "processing" && (
                      <span className="inline-flex items-center gap-1 text-mark">
                        <Spinner className="h-3 w-3" /> Reading
                      </span>
                    )}
                    {d.status === "failed" && <span className="text-[#FF9A8C]">Couldn&apos;t read this file</span>}
                    {d.status === "ready" && (
                      <span>
                        {d.processingVersion ? (
                          <span className="inline-flex items-center gap-1 text-mark">
                            <Spinner className="h-3 w-3" /> Reading version {d.processingVersion}
                          </span>
                        ) : (
                          <>
                            Version {d.currentVersion}
                            {d.pageCount ? `, ${d.pageCount} page${d.pageCount > 1 ? "s" : ""}` : ""}
                          </>
                        )}
                      </span>
                    )}
                    {d.warnings.length > 0 && (
                      <span className="inline-flex items-center text-mark" title="Open to see warnings">
                        <Icon name="warning" className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </span>
                </span>
              </button>
              {d.status === "ready" && (
                <button
                  className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-md bg-ink-700 px-2 py-1 text-[11px] font-medium text-white/80 hover:text-mark group-hover:block focus-visible:block"
                  onClick={() => onFocusDoc(d.id)}
                  title="Ask questions about this document only"
                >
                  Ask this
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      {current && (
        <Modal title="This looks like a new version" onClose={() => setPending((p) => p.slice(1))}>
          <p className="text-sm leading-relaxed text-ink-500">
            You already have <strong className="text-ink">{current.existingName}</strong>. Should this file replace it?
          </p>
          <ul className="mt-3 space-y-1.5 text-sm text-ink-500">
            <li className="flex gap-2"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-verified" /> Answers switch to the new version once it&apos;s read.</li>
            <li className="flex gap-2"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-verified" /> The old version is removed from search; older answers get marked outdated.</li>
          </ul>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              className="btn-outline"
              onClick={() => {
                void send(current.file, { asNew: true });
                setPending((p) => p.slice(1));
              }}
            >
              Keep both
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                void send(current.file, { replaceDocumentId: current.existingId });
                setPending((p) => p.slice(1));
              }}
            >
              Replace with new version
            </button>
          </div>
        </Modal>
      )}

      {details && (
        <Modal title={details.name} onClose={() => setDetails(null)} wide>
          {details.warnings.length > 0 && (
            <div className="mb-5 space-y-2">
              {details.warnings.map((w, i) => (
                <p key={i} className="flex gap-2 rounded-lg bg-mark-soft px-3 py-2.5 text-sm text-ink">
                  <Icon name="warning" className="mt-0.5 h-4 w-4 shrink-0" /> {w}
                </p>
              ))}
            </div>
          )}
          {details.error && (
            <p className="mb-5 flex gap-2 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
              <Icon name="warning" className="mt-0.5 h-4 w-4 shrink-0" /> {details.error}
            </p>
          )}
          {details.summary ? (
            <div className="space-y-5">
              <div>
                <h3 className="section-title mb-1.5">What this document covers</h3>
                <p className="text-sm leading-relaxed">{details.summary.summary}</p>
                <p className="mt-1.5 text-xs text-ink-500">Written by AI from the first pages, to help you get oriented.</p>
              </div>
              {details.summary.topics.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {details.summary.topics.map((t) => (
                    <span key={t} className="rounded-full bg-canvas px-2.5 py-1 text-xs">{t}</span>
                  ))}
                </div>
              )}
              {details.summary.questions.length > 0 && (
                <div>
                  <h3 className="section-title mb-2">Questions to try</h3>
                  <div className="flex flex-col gap-1.5">
                    {details.summary.questions.map((q) => (
                      <button
                        key={q}
                        className="rounded-lg border border-line px-3 py-2 text-left text-sm hover:border-ink/30 hover:bg-mark-soft"
                        onClick={() => {
                          setDetails(null);
                          onAsk(q);
                        }}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            details.status === "ready" && <p className="text-sm text-ink-500">No overview is available for this document.</p>
          )}

          <div className="mt-6">
            <h3 className="section-title mb-2">Versions</h3>
            <ul className="divide-y divide-line rounded-lg border border-line text-sm">
              {details.versions.map((v) => (
                <li key={v.version} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span className="min-w-0 truncate">
                    Version {v.version}: {v.filename} <span className="text-ink-500">({formatBytes(v.sizeBytes)})</span>
                  </span>
                  <span className="shrink-0 text-xs">
                    {v.version === details.currentVersion ? (
                      <span className="rounded-full bg-verified-soft px-2 py-0.5 font-medium text-verified">In use</span>
                    ) : v.status === "processing" ? (
                      <span className="text-ink-500">Reading</span>
                    ) : v.status === "failed" ? (
                      <span className="text-danger">Failed</span>
                    ) : (
                      <span className="text-ink-500">Replaced</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <button className="btn-ghost text-danger hover:bg-danger-soft hover:text-danger" onClick={() => setToDelete(details)}>
              <Icon name="trash" /> Delete document
            </button>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                className="btn-outline"
                onClick={() => {
                  setVersionTarget(details);
                  setDetails(null);
                  versionInputRef.current?.click();
                }}
              >
                <Icon name="refresh" /> Upload new version
              </button>
              {details.status === "ready" && (
                <button
                  className="btn-primary"
                  onClick={() => {
                    setDetails(null);
                    onFocusDoc(details.id);
                  }}
                >
                  <Icon name="target" /> Ask this document
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {toDelete && (
        <Modal title="Delete this document?" onClose={() => setToDelete(null)}>
          <p className="text-sm leading-relaxed text-ink-500">
            <strong className="text-ink">{toDelete.name}</strong> and all its versions will be permanently deleted. Answers in your chats that
            quoted it will be removed too. This can&apos;t be undone.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setToDelete(null)}>Cancel</button>
            <button className="btn-danger" onClick={confirmDelete}>Delete permanently</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
