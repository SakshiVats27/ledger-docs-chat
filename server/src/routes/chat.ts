import { Router } from "express";
import { z } from "zod";
import { db } from "../db.js";
import { answerQuestion } from "../lib/answer.js";
import { rateLimit, requireAuth } from "../lib/auth.js";
import { idParam, wrap } from "../lib/http.js";
import type { ChatMessage } from "../lib/openai.js";

export const chatRouter = Router();
chatRouter.use(requireAuth);

const askLimiter = rateLimit({ windowMs: 60 * 1000, max: 20, key: (req) => `ask:${req.userId}` });

function ownedConversation(userId: number, id: number) {
  return db.prepare("SELECT id, title, created_at AS createdAt FROM conversations WHERE id = ? AND user_id = ?").get(id, userId) as
    | { id: number; title: string; createdAt: string }
    | undefined;
}

chatRouter.get("/conversations", (req, res) => {
  const rows = db
    .prepare("SELECT id, title, created_at AS createdAt FROM conversations WHERE user_id = ? ORDER BY id DESC")
    .all(req.userId);
  res.json({ conversations: rows });
});

chatRouter.post("/conversations", (req, res) => {
  const r = db.prepare("INSERT INTO conversations (user_id, title) VALUES (?, ?)").run(req.userId, "New chat");
  res.status(201).json({ conversation: ownedConversation(req.userId!, Number(r.lastInsertRowid)) });
});

chatRouter.delete("/conversations/:id", (req, res) => {
  const r = db.prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?").run(idParam(req.params.id), req.userId);
  if (!r.changes) return res.status(404).json({ error: "Conversation not found" });
  res.json({ ok: true });
});

function loadMessages(conversationId: number) {
  const msgs = db
    .prepare("SELECT id, role, content, grounded, redacted, created_at AS createdAt FROM messages WHERE conversation_id = ? ORDER BY id")
    .all(conversationId) as { id: number; role: string; content: string; grounded: number; redacted: number; createdAt: string }[];
  const cites = db
    .prepare(
      `SELECT c.message_id, c.n, c.document_id AS documentId, c.doc_name AS docName, c.version, c.page, c.snippet,
              d.current_version AS currentVersion
       FROM citations c JOIN messages m ON m.id = c.message_id
       LEFT JOIN documents d ON d.id = c.document_id
       WHERE m.conversation_id = ? ORDER BY c.n`
    )
    .all(conversationId) as { message_id: number; snippet: string; version: number; currentVersion: number | null; [k: string]: unknown }[];
  const byMsg = new Map<number, unknown[]>();
  // An answer is outdated if any document it quoted has since been replaced by a newer version.
  const outdated = new Set<number>();
  for (const c of cites) {
    const { message_id, snippet, currentVersion, ...rest } = c;
    if (currentVersion != null && currentVersion > c.version) outdated.add(message_id);
    const parsed = JSON.parse(snippet) as { quote: string; snippet: string };
    const list = byMsg.get(message_id) ?? [];
    list.push({ ...rest, quote: parsed.quote, snippet: parsed.snippet });
    byMsg.set(message_id, list);
  }
  return msgs.map((m) => ({
    ...m,
    grounded: !!m.grounded,
    redacted: !!m.redacted,
    outdated: outdated.has(m.id),
    citations: byMsg.get(m.id) ?? [],
  }));
}

chatRouter.get("/conversations/:id/messages", (req, res) => {
  const conv = ownedConversation(req.userId!, idParam(req.params.id));
  if (!conv) return res.status(404).json({ error: "Conversation not found" });
  res.json({ conversation: conv, messages: loadMessages(conv.id) });
});

chatRouter.post(
  "/conversations/:id/messages",
  askLimiter,
  wrap(async (req, res) => {
    const conv = ownedConversation(req.userId!, idParam(req.params.id));
    if (!conv) return res.status(404).json({ error: "Conversation not found" });
    const { content, documentIds } = z
      .object({
        content: z.string().trim().min(1, "Ask a question").max(2000, "Question is too long"),
        documentIds: z.array(z.number().int().positive()).max(200).optional(),
      })
      .parse(req.body);

    // History for follow-up resolution: skip redacted answers so deleted content never comes back.
    // Outdated answers (from a replaced document version) are left out too, so an old figure
    // can't leak into the search query.
    const history: ChatMessage[] = loadMessages(conv.id)
      .filter((m) => !m.redacted && !m.outdated)
      .slice(-6)
      .map((m) => ({ role: m.role as ChatMessage["role"], content: m.content }));

    const answer = await answerQuestion(req.userId!, content, history, documentIds);

    db.transaction(() => {
      db.prepare("INSERT INTO messages (conversation_id, role, content) VALUES (?, 'user', ?)").run(conv.id, content);
      const r = db
        .prepare("INSERT INTO messages (conversation_id, role, content, grounded) VALUES (?, 'assistant', ?, ?)")
        .run(conv.id, answer.content, answer.grounded ? 1 : 0);
      const ins = db.prepare(
        "INSERT INTO citations (message_id, document_id, n, doc_name, version, page, snippet) VALUES (?, ?, ?, ?, ?, ?, ?)"
      );
      for (const c of answer.citations) {
        ins.run(r.lastInsertRowid, c.documentId, c.n, c.docName, c.version, c.page, JSON.stringify({ quote: c.quote, snippet: c.snippet }));
      }
      if (conv.title === "New chat") {
        db.prepare("UPDATE conversations SET title = ? WHERE id = ?").run(content.slice(0, 60), conv.id);
      }
    })();

    res.json({ messages: loadMessages(conv.id) });
  })
);
