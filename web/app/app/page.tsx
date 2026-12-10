"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnswerText, answerToClipboard } from "@/components/AnswerText";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { Icon, Spinner } from "@/components/Icon";
import { Logo, Mark } from "@/components/Logo";
import { Modal } from "@/components/Modal";
import { ScopeMenu } from "@/components/ScopeMenu";
import { SourcePanel } from "@/components/SourcePanel";
import { api, ApiError, type Citation, type Conversation, type Doc, type Message, type User } from "@/lib/api";

type Toast = { id: number; msg: string; kind: "error" | "info" };

const THINKING = ["Searching your documents", "Reading the most relevant passages", "Checking every quote against its source"];
const FALLBACK_SUGGESTIONS = ["Summarise the key points", "What are the important dates and deadlines?", "What fees or amounts are mentioned?"];

function timeAgo(sqliteUtc: string) {
  const t = new Date(sqliteUtc.replace(" ", "T") + "Z").getTime();
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export default function AppPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [convId, setConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [thinkingStep, setThinkingStep] = useState(0);
  const [source, setSource] = useState<{ msgId: number; c: Citation } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [showAccount, setShowAccount] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const uploadRef = useRef<(files: FileList | File[]) => void>(() => {});

  const notify = useCallback((msg: string, kind: "error" | "info" = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }, []);

  const handleAuth = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        router.replace("/login");
        return true;
      }
      return false;
    },
    [router]
  );

  const loadDocs = useCallback(async () => {
    try {
      const { documents } = await api<{ documents: Doc[] }>("/documents");
      setDocs(documents);
    } catch (e) {
      if (!handleAuth(e)) notify((e as Error).message, "error");
    }
  }, [handleAuth, notify]);

  const loadConvs = useCallback(async () => {
    const { conversations } = await api<{ conversations: Conversation[] }>("/chat/conversations");
    setConvs(conversations);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const { user } = await api<{ user: User }>("/auth/me");
        setUser(user);
        await loadDocs();
        await loadConvs();
      } catch (e) {
        if (!handleAuth(e)) notify((e as Error).message, "error");
      }
    })();
  }, [handleAuth, loadConvs, loadDocs, notify]);

  // Poll while anything is being read.
  const processing = docs.some((d) => d.status === "processing" || d.processingVersion);
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(loadDocs, 2000);
    return () => clearInterval(t);
  }, [processing, loadDocs]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, asking]);

  // Cycle the progress line while an answer is being prepared.
  useEffect(() => {
    if (!asking) return setThinkingStep(0);
    const t = setInterval(() => setThinkingStep((s) => Math.min(s + 1, THINKING.length - 1)), 1600);
    return () => clearInterval(t);
  }, [asking]);

  // "/" focuses the question box, like most search tools.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA"].includes(el.tagName)) {
        e.preventDefault();
        composerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Auto-grow the question box.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  async function openConv(id: number) {
    setConvId(id);
    setSource(null);
    setSidebarOpen(false);
    try {
      const { messages } = await api<{ messages: Message[] }>(`/chat/conversations/${id}/messages`);
      setMessages(messages);
    } catch (e) {
      if (!handleAuth(e)) notify((e as Error).message, "error");
    }
  }

  function newChat() {
    setConvId(null);
    setMessages([]);
    setSource(null);
    setSidebarOpen(false);
    setTimeout(() => composerRef.current?.focus(), 0);
  }

  async function deleteConv(id: number) {
    try {
      await api(`/chat/conversations/${id}`, { method: "DELETE" });
      if (id === convId) newChat();
      await loadConvs();
    } catch (e) {
      notify((e as Error).message, "error");
    }
  }

  const readyDocs = docs.filter((d) => d.status === "ready");
  const searchIds = readyDocs.filter((d) => !excluded.has(d.id)).map((d) => d.id);
  const scoped = searchIds.length < readyDocs.length;

  async function ask(question: string) {
    const q = question.trim();
    if (!q || asking) return;
    if (!readyDocs.length) return notify("Upload a document and wait until it's ready, then ask your question.", "error");
    if (!searchIds.length) return notify("Choose at least one document to search.", "error");
    setAsking(q);
    setInput("");
    try {
      let id = convId;
      if (!id) {
        const { conversation } = await api<{ conversation: Conversation }>("/chat/conversations", { method: "POST" });
        id = conversation.id;
        setConvId(id);
      }
      const { messages } = await api<{ messages: Message[] }>(`/chat/conversations/${id}/messages`, {
        method: "POST",
        json: { content: q, documentIds: scoped ? searchIds : undefined },
      });
      setMessages(messages);
      await loadConvs();
      // Show the first source straight away on wide screens: the passage is the point.
      const last = messages[messages.length - 1];
      if (last?.grounded && last.citations[0] && window.matchMedia("(min-width: 1024px)").matches) {
        setSource({ msgId: last.id, c: last.citations[0] });
      }
    } catch (e) {
      if (!handleAuth(e)) {
        notify((e as Error).message, "error");
        setInput(q);
      }
    } finally {
      setAsking(null);
    }
  }

  function focusDoc(id: number) {
    setExcluded(new Set(readyDocs.filter((d) => d.id !== id).map((d) => d.id)));
    setSidebarOpen(false);
    setSource(null);
    const name = docs.find((d) => d.id === id)?.name;
    if (name) notify(`Now searching only ${name}`, "info");
    composerRef.current?.focus();
  }

  async function copyAnswer(m: Message) {
    try {
      await navigator.clipboard.writeText(answerToClipboard(m.content, m.citations));
      setCopied(m.id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      notify("Couldn't copy to the clipboard.", "error");
    }
  }

  async function logout() {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  // After a document is deleted or replaced, refresh the open chat (redacted / outdated answers).
  const onDocsChanged = useCallback(async () => {
    await loadDocs();
    if (convId) {
      const fresh = await api<{ messages: Message[] }>(`/chat/conversations/${convId}/messages`).catch(() => null);
      if (fresh) setMessages(fresh.messages);
      setSource(null);
    }
  }, [loadDocs, convId]);

  const suggestions = (() => {
    const fromDocs = readyDocs.filter((d) => !excluded.has(d.id)).flatMap((d) => d.summary?.questions ?? []);
    return (fromDocs.length ? fromDocs : FALLBACK_SUGGESTIONS).slice(0, 4);
  })();

  if (!user) {
    return (
      <div className="flex h-full items-center justify-center">
        <Mark size={40} />
      </div>
    );
  }

  const title = convs.find((c) => c.id === convId)?.title ?? "New chat";

  return (
    <div className="flex h-full overflow-hidden">
      {/* Sidebar */}
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-ink/50 lg:hidden" onClick={() => setSidebarOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[288px] flex-col bg-ink text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-4 pb-3 pt-4">
          <Logo tone="light" size={26} />
          <button className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
            <Icon name="x" />
          </button>
        </div>
        <div className="px-3 pb-2">
          <button className="btn-mark w-full" onClick={newChat}>
            <Icon name="plus" strokeWidth={2.4} /> New chat
          </button>
        </div>

        <DocumentsPanel
          docs={docs}
          onChanged={onDocsChanged}
          onAsk={ask}
          onFocusDoc={focusDoc}
          notify={notify}
          registerUpload={(fn) => (uploadRef.current = fn)}
        />

        <div className="max-h-[34%] min-h-0 overflow-y-auto border-t border-white/10 px-2 py-3">
          <h2 className="px-2 pb-1.5 text-[13px] font-semibold text-white/60">Chats</h2>
          {convs.length === 0 && <p className="px-2 text-xs text-white/40">Your questions will appear here.</p>}
          <ul className="space-y-0.5">
            {convs.map((c) => (
              <li key={c.id} className="group flex items-center rounded-lg hover:bg-white/[0.07]">
                <button
                  className={`min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mark ${
                    c.id === convId ? "bg-white/10" : ""
                  }`}
                  onClick={() => openConv(c.id)}
                >
                  <span className={`block truncate text-sm ${c.id === convId ? "text-white" : "text-white/80"}`}>{c.title}</span>
                  <span className="text-[11px] text-white/40">{timeAgo(c.createdAt)}</span>
                </button>
                <button
                  className="mr-1 rounded p-1.5 text-white/40 opacity-0 hover:text-[#FF9A8C] focus-visible:opacity-100 group-hover:opacity-100"
                  onClick={() => deleteConv(c.id)}
                  aria-label={`Delete chat ${c.title}`}
                  title="Delete chat"
                >
                  <Icon name="trash" className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center gap-2 border-t border-white/10 px-3 py-3">
          <button
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-white/[0.07]"
            onClick={() => setShowAccount(true)}
            title="Account"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-mark text-xs font-bold uppercase text-ink">
              {user.email[0]}
            </span>
            <span className="truncate text-xs text-white/70">{user.email}</span>
          </button>
          <button className="rounded-md p-1.5 text-white/50 hover:bg-white/10 hover:text-white" onClick={logout} title="Sign out" aria-label="Sign out">
            <Icon name="logout" />
          </button>
        </div>
      </aside>

      {/* Chat */}
      <main
        className="relative flex min-w-0 flex-1 flex-col"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          uploadRef.current(e.dataTransfer.files);
        }}
      >
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-white px-4">
          <button className="btn-ghost -ml-2 px-2 lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
            <Icon name="menu" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h1>
          <ScopeMenu docs={docs} excluded={excluded} setExcluded={setExcluded} />
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
            {messages.length === 0 && !asking && (
              <EmptyState
                hasDocs={docs.length > 0}
                hasReady={readyDocs.length > 0}
                suggestions={suggestions}
                onUpload={() => document.getElementById("ledger-upload-input")?.click()}
                onAsk={ask}
              />
            )}

            <div className="space-y-6">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[15px] text-white">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="flex gap-3">
                    <div className="pt-0.5">
                      <Mark size={28} />
                    </div>
                    <div className="min-w-0 flex-1">
                      {m.grounded ? (
                        <div className={`rounded-xl border bg-white p-4 shadow-sm ${m.outdated ? "border-mark-strong/60" : "border-line"}`}>
                          {m.outdated ? (
                            <p className="mb-2 flex gap-1.5 text-xs font-medium text-ink">
                              <Icon name="warning" className="mt-px h-3.5 w-3.5 shrink-0" />
                              Outdated: a document this answer quoted now has a newer version. Ask again for a current answer.
                            </p>
                          ) : (
                            <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-verified-soft px-2 py-0.5 text-xs font-medium text-verified">
                              <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.4} />
                              Checked against {m.citations.length} passage{m.citations.length > 1 ? "s" : ""}
                            </p>
                          )}
                          <div className={m.outdated ? "opacity-60" : ""}>
                            <AnswerText
                              text={m.content}
                              citations={m.citations}
                              active={source?.msgId === m.id ? source.c.n : null}
                              onCite={(c) => setSource({ msgId: m.id, c })}
                            />
                          </div>
                          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
                            {m.citations.map((c) => {
                              const on = source?.msgId === m.id && source.c.n === c.n;
                              return (
                                <button
                                  key={c.n}
                                  onClick={() => setSource({ msgId: m.id, c })}
                                  className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors ${
                                    on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-500 hover:border-ink/30 hover:text-ink"
                                  }`}
                                >
                                  <span className={`rounded px-1 text-[10px] font-bold ${on ? "bg-mark text-ink" : "bg-mark text-ink"}`}>{c.n}</span>
                                  <span className="truncate">{c.docName}</span>
                                  {c.page ? <span className="shrink-0 opacity-70">p. {c.page}</span> : null}
                                </button>
                              );
                            })}
                            <button
                              className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-ink-500 hover:bg-canvas hover:text-ink"
                              onClick={() => copyAnswer(m)}
                            >
                              <Icon name={copied === m.id ? "check" : "copy"} className="h-3.5 w-3.5" />
                              {copied === m.id ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>
                      ) : m.redacted ? (
                        <div className="flex gap-2 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-ink-500">
                          <Icon name="trash" className="mt-0.5 h-4 w-4 shrink-0" />
                          {m.content}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-ink/25 bg-white px-4 py-3">
                          <p className="flex gap-2 text-[15px]">
                            <Icon name="search" className="mt-1 h-4 w-4 shrink-0 text-ink-500" />
                            {m.content}
                          </p>
                          {scoped && (
                            <button className="mt-2 text-sm font-medium text-ink underline underline-offset-4" onClick={() => setExcluded(new Set())}>
                              Search all documents instead
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              )}

              {asking && (
                <>
                  <div className="flex justify-end">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[15px] text-white">{asking}</div>
                  </div>
                  <div className="flex gap-3" aria-live="polite">
                    <Mark size={28} />
                    <div className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink-500 shadow-sm">
                      <Spinner className="h-4 w-4 text-ink" />
                      {THINKING[thinkingStep]}…
                    </div>
                  </div>
                </>
              )}
              <div ref={bottomRef} />
            </div>
          </div>
        </div>

        <form
          className="shrink-0 bg-gradient-to-t from-canvas via-canvas to-canvas/0 px-4 pb-4 pt-2 sm:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
        >
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2 rounded-2xl border border-line bg-white p-2 shadow-lift focus-within:border-ink/40">
              <textarea
                ref={composerRef}
                className="max-h-[180px] min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none placeholder:text-ink-300"
                rows={1}
                maxLength={2000}
                placeholder={readyDocs.length ? "Ask about your documents" : "Upload a document to start"}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void ask(input);
                  }
                }}
                disabled={!!asking}
                aria-label="Your question"
              />
              <button className="btn-primary h-10 w-10 shrink-0 p-0" disabled={!!asking || !input.trim()} aria-label="Ask">
                {asking ? <Spinner /> : <Icon name="send" strokeWidth={2.2} />}
              </button>
            </div>
            <p className="mt-2 hidden px-2 text-xs text-ink-500 sm:block">
              Answers come only from your documents. Press Enter to ask, Shift+Enter for a new line, / to jump here.
            </p>
          </div>
        </form>

        {dragging && (
          <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-ink bg-mark-soft/90">
            <p className="flex items-center gap-2 text-lg font-semibold">
              <Icon name="upload" className="h-5 w-5" /> Drop files to upload
            </p>
          </div>
        )}
      </main>

      {source && (
        <SourcePanel
          citation={source.c}
          canFocus={readyDocs.some((d) => d.id === source.c.documentId)}
          onFocusDoc={focusDoc}
          onClose={() => setSource(null)}
        />
      )}

      {showAccount && <AccountModal email={user.email} onClose={() => setShowAccount(false)} onDeleted={() => router.replace("/signup")} />}

      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(24rem,calc(100%-2rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex animate-rise gap-2.5 rounded-xl px-4 py-3 text-sm shadow-lift ${
              t.kind === "error" ? "bg-danger text-white" : "bg-ink text-white"
            }`}
            role="status"
          >
            <Icon name={t.kind === "error" ? "warning" : "checkCircle"} className={`mt-0.5 h-4 w-4 shrink-0 ${t.kind === "error" ? "" : "text-mark"}`} />
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyState({
  hasDocs,
  hasReady,
  suggestions,
  onUpload,
  onAsk,
}: {
  hasDocs: boolean;
  hasReady: boolean;
  suggestions: string[];
  onUpload: () => void;
  onAsk: (q: string) => void;
}) {
  if (!hasDocs) {
    return (
      <div className="mx-auto mt-6 max-w-xl text-center sm:mt-14">
        <Mark size={44} />
        <h2 className="mt-5 text-2xl font-semibold tracking-[-0.02em]">Start with a document</h2>
        <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-ink-500">
          Upload a contract, policy, manual or report. Then ask anything, and every answer will point to the passage it came from.
        </p>
        <button
          onClick={onUpload}
          className="mt-8 flex w-full flex-col items-center rounded-2xl border-2 border-dashed border-line bg-white px-6 py-10 transition-colors hover:border-ink/40 hover:bg-mark-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mark-strong"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-mark text-ink">
            <Icon name="upload" className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <span className="mt-3 font-semibold">Choose files or drop them here</span>
          <span className="mt-1 text-sm text-ink-500">PDF, Word, TXT, Markdown or CSV, up to 25 MB each</span>
        </button>
        <ol className="mt-8 grid gap-4 text-left text-sm sm:grid-cols-3">
          {["Upload a file", "Ask a question", "Click a number to see the passage"].map((s, i) => (
            <li key={s} className="flex items-center gap-2.5 text-ink-500">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-semibold text-mark">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (!hasReady) {
    return (
      <div className="mx-auto mt-14 max-w-md text-center">
        <Spinner className="mx-auto h-8 w-8 text-ink" />
        <h2 className="mt-5 text-xl font-semibold">Reading your document</h2>
        <p className="mt-2 text-[15px] text-ink-500">
          Long PDFs can take a minute. You can start asking as soon as it says Version 1 in the sidebar.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto mt-6 max-w-xl sm:mt-14">
      <Mark size={40} />
      <h2 className="mt-5 text-2xl font-semibold tracking-[-0.02em]">What would you like to know?</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-500">
        Ask in plain language. If your documents don&apos;t contain the answer, Ledger will tell you instead of guessing.
      </p>
      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        {suggestions.map((q) => (
          <button
            key={q}
            onClick={() => onAsk(q)}
            className="rounded-xl border border-line bg-white px-4 py-3 text-left text-sm leading-snug transition-colors hover:border-ink/30 hover:bg-mark-soft/50"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

function AccountModal({ email, onClose, onDeleted }: { email: string; onClose: () => void; onDeleted: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Your account" onClose={onClose}>
      <div className="flex items-center gap-3 rounded-xl bg-canvas p-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-mark text-sm font-bold uppercase text-ink">{email[0]}</span>
        <span className="min-w-0 truncate text-sm">{email}</span>
      </div>
      <div className="mt-6 rounded-xl border border-danger/30 p-4">
        <h3 className="text-sm font-semibold text-danger">Delete account</h3>
        <p className="mt-1 text-sm leading-relaxed text-ink-500">
          Permanently deletes your account, every document, every chat and everything taken from them. This can&apos;t be undone.
        </p>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await api("/auth/account", { method: "DELETE", json: { password } });
              onDeleted();
            } catch (err) {
              setError((err as Error).message);
              setBusy(false);
            }
          }}
        >
          <input
            className="input"
            type="password"
            placeholder="Enter your password to confirm"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            aria-label="Password"
          />
          <button className="btn-danger shrink-0" disabled={busy}>{busy ? "Deleting…" : "Delete account"}</button>
        </form>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
