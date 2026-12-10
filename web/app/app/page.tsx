"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnswerText } from "@/components/AnswerText";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { Modal } from "@/components/Modal";
import { SourcePanel } from "@/components/SourcePanel";
import { api, ApiError, type Citation, type Conversation, type Doc, type Message, type User } from "@/lib/api";

type Toast = { id: number; msg: string; kind: "error" | "info" };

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
  const [source, setSource] = useState<{ msgId: number; c: Citation } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [showAccount, setShowAccount] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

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
    return conversations;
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

  // Poll while anything is processing.
  const processing = docs.some((d) => d.status === "processing" || d.processingVersion);
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(loadDocs, 2000);
    return () => clearInterval(t);
  }, [processing, loadDocs]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, asking]);

  async function openConv(id: number) {
    setConvId(id);
    setSource(null);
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

  async function ask(question: string) {
    const q = question.trim();
    if (!q || asking) return;
    if (!readyDocs.length) return notify("Upload a document and wait for it to finish processing first.", "error");
    if (!searchIds.length) return notify("Select at least one document to search.", "error");
    setAsking(q);
    setInput("");
    try {
      let id = convId;
      if (!id) {
        const { conversation } = await api<{ conversation: Conversation }>("/chat/conversations", { method: "POST" });
        id = conversation.id;
        setConvId(id);
      }
      const all = searchIds.length === readyDocs.length;
      const { messages } = await api<{ messages: Message[] }>(`/chat/conversations/${id}/messages`, {
        method: "POST",
        json: { content: q, documentIds: all ? undefined : searchIds },
      });
      setMessages(messages);
      await loadConvs();
    } catch (e) {
      if (!handleAuth(e)) {
        notify((e as Error).message, "error");
        setInput(q);
      }
    } finally {
      setAsking(null);
    }
  }

  function toggleDoc(id: number) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function logout() {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }

  // If a document is deleted, refresh the open chat so redacted answers disappear.
  const onDocsChanged = useCallback(async () => {
    await loadDocs();
    if (convId) {
      const fresh = await api<{ messages: Message[] }>(`/chat/conversations/${convId}/messages`).catch(() => null);
      if (fresh) setMessages(fresh.messages);
      setSource(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDocs, convId]);

  if (!user) {
    return <div className="flex h-full items-center justify-center text-sm text-ink-faint">Loading…</div>;
  }

  return (
    <div className="flex h-full">
      {/* Sidebar */}
      <aside className="flex w-72 shrink-0 flex-col border-r border-paper-line bg-paper">
        <div className="flex items-center justify-between px-4 py-4">
          <span className="font-serif text-xl font-semibold tracking-tight">Ledger</span>
          <button className="btn-ghost px-2 py-1 text-xs" onClick={newChat}>New chat</button>
        </div>
        <DocumentsPanel docs={docs} excluded={excluded} onToggle={toggleDoc} onChanged={onDocsChanged} onAsk={ask} notify={notify} />
        <div className="max-h-[35%] min-h-0 overflow-y-auto border-t border-paper-line px-2 py-3">
          <h2 className="label px-2">Chats</h2>
          {convs.length === 0 && <p className="px-2 text-xs text-ink-faint">No chats yet.</p>}
          <ul>
            {convs.map((c) => (
              <li key={c.id} className="group flex items-center">
                <button
                  className={`min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm ${c.id === convId ? "bg-black/5 font-medium" : "hover:bg-black/[0.03]"}`}
                  onClick={() => openConv(c.id)}
                >
                  {c.title}
                </button>
                <button
                  className="invisible px-2 text-xs text-ink-faint hover:text-red-600 group-hover:visible"
                  onClick={() => deleteConv(c.id)}
                  aria-label="Delete chat"
                  title="Delete chat"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex items-center justify-between border-t border-paper-line px-4 py-3 text-xs">
          <button className="truncate text-ink-soft hover:text-ink" onClick={() => setShowAccount(true)} title="Account">
            {user.email}
          </button>
          <button className="text-ink-soft hover:text-ink" onClick={logout}>Sign out</button>
        </div>
      </aside>

      {/* Chat */}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-6 py-8">
            {messages.length === 0 && !asking && (
              <div className="mt-16 text-center">
                <h1 className="font-serif text-3xl">Ask your documents</h1>
                <p className="mx-auto mt-3 max-w-md text-sm text-ink-soft">
                  {readyDocs.length
                    ? `Searching ${searchIds.length} of ${readyDocs.length} document${readyDocs.length > 1 ? "s" : ""}. Every answer links to the passage it came from. If your documents don't contain the answer, you'll be told so.`
                    : docs.length
                      ? "Your documents are being processed. You can ask as soon as one is ready."
                      : "Upload a PDF, Word, text or CSV file on the left to get started."}
                </p>
              </div>
            )}
            <div className="space-y-6">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-ink px-4 py-2.5 text-sm text-white">{m.content}</div>
                  </div>
                ) : (
                  <div key={m.id} className="max-w-[95%]">
                    {m.grounded && m.outdated && (
                      <p className="mb-1 rounded-t-lg bg-amber-50 px-4 py-2 text-xs text-amber-800">
                        ⚠ Outdated: a document this answer quoted has a newer version. Ask again to get an answer from the latest version.
                      </p>
                    )}
                    {m.grounded ? (
                      <div className={`rounded-lg border border-paper-line bg-white p-4 text-[15px] ${m.outdated ? "opacity-60" : ""}`}>
                        <AnswerText
                          text={m.content}
                          citations={m.citations}
                          active={source?.msgId === m.id ? source.c.n : null}
                          onCite={(c) => setSource({ msgId: m.id, c })}
                        />
                        <ol className="mt-4 space-y-1 border-t border-paper-line pt-3 text-xs">
                          {m.citations.map((c) => (
                            <li key={c.n}>
                              <button className="text-left text-ink-soft hover:text-ink" onClick={() => setSource({ msgId: m.id, c })}>
                                <span className="font-semibold text-accent">[{c.n}]</span> {c.docName}
                                {c.page ? `, p. ${c.page}` : ""} <span className="text-ink-faint">(v{c.version})</span>
                              </button>
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : (
                      <div className={`rounded-lg border border-dashed px-4 py-3 text-sm ${m.redacted ? "border-paper-line text-ink-faint" : "border-amber-300 bg-amber-50/50 text-ink-soft"}`}>
                        {m.redacted ? "🗑 " : "ⓘ "}
                        {m.content}
                      </div>
                    )}
                  </div>
                )
              )}
              {asking && (
                <>
                  <div className="flex justify-end">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-ink/80 px-4 py-2.5 text-sm text-white">{asking}</div>
                  </div>
                  <div className="text-sm text-ink-faint">
                    <span className="animate-pulse">Searching your documents and checking sources…</span>
                  </div>
                </>
              )}
              <div ref={bottomRef} />
            </div>
          </div>
        </div>
        <form
          className="border-t border-paper-line bg-paper px-6 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
        >
          <div className="mx-auto flex max-w-3xl items-end gap-2">
            <textarea
              className="input min-h-[44px] resize-none"
              rows={1}
              maxLength={2000}
              placeholder={readyDocs.length ? "Ask a question about your documents…" : "Upload a document to start"}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void ask(input);
                }
              }}
              disabled={!!asking}
            />
            <button className="btn-primary h-[44px] px-4" disabled={!!asking || !input.trim()}>Ask</button>
          </div>
          {readyDocs.length > 0 && searchIds.length < readyDocs.length && (
            <p className="mx-auto mt-2 max-w-3xl text-xs text-ink-faint">
              Searching only {searchIds.length} of {readyDocs.length} documents (uncheck/check documents on the left).
            </p>
          )}
        </form>
      </main>

      {source && <SourcePanel citation={source.c} onClose={() => setSource(null)} />}

      {showAccount && <AccountModal email={user.email} onClose={() => setShowAccount(false)} onDeleted={() => router.replace("/signup")} />}

      <div className="pointer-events-none fixed bottom-4 right-4 z-50 space-y-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto max-w-sm rounded-md px-4 py-3 text-sm shadow-lg ${t.kind === "error" ? "bg-red-600 text-white" : "bg-ink text-white"}`}
            role="status"
          >
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}

function AccountModal({ email, onClose, onDeleted }: { email: string; onClose: () => void; onDeleted: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title="Account" onClose={onClose}>
      <p className="text-sm text-ink-soft">Signed in as <strong className="text-ink">{email}</strong>.</p>
      <div className="mt-6 rounded-md border border-red-200 p-4">
        <h3 className="text-sm font-medium text-red-700">Delete account</h3>
        <p className="mt-1 text-sm text-ink-soft">Permanently deletes your account, all documents, all chats and everything derived from them.</p>
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api("/auth/account", { method: "DELETE", json: { password } });
              onDeleted();
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          <input className="input" type="password" placeholder="Confirm password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button className="btn-danger shrink-0">Delete</button>
        </form>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}
