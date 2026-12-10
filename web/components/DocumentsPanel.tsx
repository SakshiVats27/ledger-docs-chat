"use client";

import { useRef, useState } from "react";
import { api, ApiError, formatBytes, type Doc, type DocVersion } from "@/lib/api";
import { Modal } from "./Modal";

type Props = {
  docs: Doc[];
  excluded: Set<number>;
  onToggle: (id: number) => void;
  onChanged: () => void;
  onAsk: (q: string) => void;
  notify: (msg: string, kind?: "error" | "info") => void;
};

type Pending = { file: File; existingId: number; existingName: string };

export function DocumentsPanel({ docs, excluded, onToggle, onChanged, onAsk, notify }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const versionInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [pending, setPending] = useState<Pending[]>([]);
  const [versionTarget, setVersionTarget] = useState<Doc | null>(null);
  const [details, setDetails] = useState<(Doc & { versions: DocVersion[] }) | null>(null);
  const [toDelete, setToDelete] = useState<Doc | null>(null);
  const [dragOver, setDragOver] = useState(false);

  async function send(file: File, opts: { replaceDocumentId?: number; asNew?: boolean } = {}) {
    const form = new FormData();
    form.append("file", file);
    if (opts.replaceDocumentId) form.append("replaceDocumentId", String(opts.replaceDocumentId));
    if (opts.asNew) form.append("asNew", "true");
    setUploading((n) => n + 1);
    try {
      await api("/documents", { method: "POST", body: form });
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
        `Deleted "${toDelete.name}"` + (r.redactedAnswers ? ` and removed ${r.redactedAnswers} answer(s) that quoted it.` : "."),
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

  return (
    <section
      className={`flex min-h-0 flex-1 flex-col ${dragOver ? "bg-accent-soft" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        uploadFiles(e.dataTransfer.files);
      }}
    >
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h2 className="label mb-0">Documents</h2>
        <button className="btn-ghost px-2 py-1 text-xs" onClick={() => inputRef.current?.click()} disabled={uploading > 0}>
          {uploading ? "Uploading…" : "+ Upload"}
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept=".pdf,.docx,.txt,.md,.csv"
          onChange={(e) => {
            uploadFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={versionInputRef}
          type="file"
          hidden
          accept=".pdf,.docx,.txt,.md,.csv"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && versionTarget) void send(f, { replaceDocumentId: versionTarget.id });
            setVersionTarget(null);
            e.target.value = "";
          }}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {docs.length === 0 && (
          <button
            onClick={() => inputRef.current?.click()}
            className="mx-2 mt-2 w-[calc(100%-1rem)] rounded-lg border border-dashed border-paper-line p-6 text-center text-sm text-ink-soft hover:border-ink/30"
          >
            Drop files here or click to upload
            <span className="mt-1 block text-xs text-ink-faint">PDF, DOCX, TXT, MD, CSV</span>
          </button>
        )}
        <ul className="space-y-1">
          {docs.map((d) => (
            <li key={d.id} className="group rounded-md px-2 py-2 hover:bg-black/[0.03]">
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1 accent-ink"
                  checked={d.status === "ready" && !excluded.has(d.id)}
                  disabled={d.status !== "ready"}
                  onChange={() => onToggle(d.id)}
                  title="Include in search"
                  aria-label={`Include ${d.name} in search`}
                />
                <button className="min-w-0 flex-1 text-left" onClick={() => openDetails(d)}>
                  <span className="block truncate text-sm font-medium" title={d.name}>{d.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-faint">
                    {d.status === "processing" && <span className="animate-pulse text-accent">Processing…</span>}
                    {d.status === "failed" && <span className="text-red-600">Failed</span>}
                    {d.status === "ready" && (
                      <>
                        <span>v{d.currentVersion}</span>
                        {d.pageCount ? <span>{d.pageCount} pages</span> : null}
                      </>
                    )}
                    {d.processingVersion && d.status === "ready" && (
                      <span className="animate-pulse text-accent">v{d.processingVersion} processing…</span>
                    )}
                    {d.warnings.length > 0 && <span className="text-amber-600" title={d.warnings.join("\n\n")}>⚠ check</span>}
                  </span>
                  {d.error && <span className="mt-1 block text-xs text-red-600">{d.error}</span>}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {current && (
        <Modal title="Same name as an existing document" onClose={() => setPending((p) => p.slice(1))}>
          <p className="text-sm text-ink-soft">
            You already have <strong className="text-ink">{current.existingName}</strong>. Is this a newer version of it?
          </p>
          <p className="mt-2 text-sm text-ink-soft">
            A new version replaces the old one for answers as soon as it is processed. The old version's text is removed from search, and older answers that quoted it are marked outdated.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <button
              className="btn-ghost"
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
              Upload as new version
            </button>
          </div>
        </Modal>
      )}

      {details && (
        <Modal title={details.name} onClose={() => setDetails(null)} wide>
          {details.warnings.length > 0 && (
            <div className="mb-4 space-y-2">
              {details.warnings.map((w, i) => (
                <p key={i} className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">⚠ {w}</p>
              ))}
            </div>
          )}
          {details.error && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{details.error}</p>}
          {details.summary ? (
            <div className="space-y-4">
              <div>
                <h3 className="label">What this document covers</h3>
                <p className="text-sm leading-relaxed">{details.summary.summary}</p>
                <p className="mt-1 text-xs text-ink-faint">AI-generated overview from the first pages. Check the document for details.</p>
              </div>
              {details.summary.topics.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {details.summary.topics.map((t) => (
                    <span key={t} className="rounded-full bg-black/5 px-2 py-0.5 text-xs">{t}</span>
                  ))}
                </div>
              )}
              {details.summary.questions.length > 0 && (
                <div>
                  <h3 className="label">Try asking</h3>
                  <ul className="space-y-1">
                    {details.summary.questions.map((q) => (
                      <li key={q}>
                        <button
                          className="text-left text-sm text-accent hover:underline"
                          onClick={() => {
                            setDetails(null);
                            onAsk(q);
                          }}
                        >
                          {q}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            details.status === "ready" && <p className="text-sm text-ink-soft">No overview available.</p>
          )}

          <div className="mt-6">
            <h3 className="label">Versions</h3>
            <ul className="divide-y divide-paper-line rounded-md border border-paper-line text-sm">
              {details.versions.map((v) => (
                <li key={v.version} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0 truncate">
                    v{v.version} · {v.filename} <span className="text-ink-faint">({formatBytes(v.sizeBytes)})</span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-faint">
                    {v.version === details.currentVersion ? (
                      <span className="font-medium text-green-700">answering</span>
                    ) : v.status === "processing" ? (
                      "processing"
                    ) : v.status === "failed" ? (
                      <span className="text-red-600">failed</span>
                    ) : (
                      "replaced"
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 flex justify-between gap-2">
            <button className="btn-ghost text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setToDelete(details)}>
              Delete document
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                setVersionTarget(details);
                setDetails(null);
                versionInputRef.current?.click();
              }}
            >
              Upload new version
            </button>
          </div>
        </Modal>
      )}

      {toDelete && (
        <Modal title="Delete document?" onClose={() => setToDelete(null)}>
          <p className="text-sm text-ink-soft">
            <strong className="text-ink">{toDelete.name}</strong> and all its versions will be permanently deleted. Any answers in
            your chats that quoted it will be removed too. This can&apos;t be undone.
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
