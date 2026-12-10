import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "./config.js";

mkdirSync(dirname(config.databasePath), { recursive: true });

export const db = new Database(config.databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
// Deleted rows are overwritten with zeros, so "deleted" means gone from the file too.
db.pragma("secure_delete = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Password reset tokens: only a SHA-256 hash is stored; single use; short expiry.
CREATE TABLE IF NOT EXISTS password_resets (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  INTEGER NOT NULL,           -- unix ms
  used_at     INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);

-- One row per logical document. Only chunks of current_version are ever searchable.
CREATE TABLE IF NOT EXISTS documents (
  id               INTEGER PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  current_version  INTEGER NOT NULL DEFAULT 0,      -- 0 = no ready version yet
  status           TEXT NOT NULL DEFAULT 'processing', -- processing | ready | failed
  error            TEXT,
  page_count       INTEGER,
  chunk_count      INTEGER NOT NULL DEFAULT 0,
  summary          TEXT,
  warnings         TEXT NOT NULL DEFAULT '[]',      -- JSON array of strings
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_documents_user ON documents(user_id);

-- Metadata only (no content): lets the user see what version they are on.
CREATE TABLE IF NOT EXISTS document_versions (
  id           INTEGER PRIMARY KEY,
  document_id  INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version      INTEGER NOT NULL,
  filename     TEXT NOT NULL,
  mime         TEXT NOT NULL,
  size_bytes   INTEGER NOT NULL,
  sha256       TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'processing',
  uploaded_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(document_id, version)
);

CREATE TABLE IF NOT EXISTS chunks (
  id           INTEGER PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id  INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version      INTEGER NOT NULL,
  page         INTEGER,
  chunk_index  INTEGER NOT NULL,
  text         TEXT NOT NULL,
  embedding    BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(document_id, version);
CREATE INDEX IF NOT EXISTS idx_chunks_user ON chunks(user_id);

-- Keyword index (BM25). Kept in sync manually; chunk_id/user_id are filters only.
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
  text,
  chunk_id UNINDEXED,
  user_id UNINDEXED,
  tokenize = 'porter unicode61'
);

CREATE TABLE IF NOT EXISTS conversations (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id);

CREATE TABLE IF NOT EXISTS messages (
  id               INTEGER PRIMARY KEY,
  conversation_id  INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role             TEXT NOT NULL,          -- user | assistant
  content          TEXT NOT NULL,
  grounded         INTEGER NOT NULL DEFAULT 0,
  redacted         INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);

-- Which document each answer drew from. Deleting a document redacts these answers.
CREATE TABLE IF NOT EXISTS citations (
  id           INTEGER PRIMARY KEY,
  message_id   INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  document_id  INTEGER NOT NULL,
  n            INTEGER NOT NULL,
  doc_name     TEXT NOT NULL,
  version      INTEGER NOT NULL,
  page         INTEGER,
  snippet      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_citations_doc ON citations(document_id);
CREATE INDEX IF NOT EXISTS idx_citations_msg ON citations(message_id);
`);

// Migration: session_version lets a password reset sign out every existing session.
const userCols = db.prepare("PRAGMA table_info(users)").all() as { name: string }[];
if (!userCols.some((c) => c.name === "session_version")) {
  db.exec("ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0");
}
db.exec("DELETE FROM password_resets WHERE expires_at < " + (Date.now() - 24 * 60 * 60 * 1000));

// A crash mid-ingest would leave documents stuck in "processing"; recover on boot.
db.exec(`
  UPDATE documents SET status = CASE WHEN current_version > 0 THEN 'ready' ELSE 'failed' END,
    error = CASE WHEN current_version > 0 THEN error ELSE 'Processing was interrupted. Please upload again.' END
  WHERE status = 'processing';
  UPDATE document_versions SET status = 'failed' WHERE status = 'processing';
  DELETE FROM chunks WHERE version <> (SELECT current_version FROM documents d WHERE d.id = chunks.document_id);
  DELETE FROM chunks_fts WHERE chunk_id NOT IN (SELECT id FROM chunks);
`);

/** Remove chunks (and their keyword index rows) for a document, optionally only one version. */
export function deleteChunks(documentId: number, opts: { exceptVersion?: number; onlyVersion?: number } = {}) {
  let where = "document_id = ?";
  const params: number[] = [documentId];
  if (opts.exceptVersion !== undefined) {
    where += " AND version <> ?";
    params.push(opts.exceptVersion);
  }
  if (opts.onlyVersion !== undefined) {
    where += " AND version = ?";
    params.push(opts.onlyVersion);
  }
  db.prepare(`DELETE FROM chunks_fts WHERE chunk_id IN (SELECT id FROM chunks WHERE ${where})`).run(...params);
  db.prepare(`DELETE FROM chunks WHERE ${where}`).run(...params);
}

/**
 * Deleting a document must also remove what was taken from it: answers that cited it
 * are redacted (text and citations wiped), not just unlinked.
 */
export function redactAnswersCiting(documentId: number) {
  const msgIds = db
    .prepare("SELECT DISTINCT message_id AS id FROM citations WHERE document_id = ?")
    .all(documentId) as { id: number }[];
  const redact = db.prepare(
    "UPDATE messages SET content = '[This answer was removed because a document it came from was deleted.]', redacted = 1, grounded = 0 WHERE id = ?"
  );
  const delCites = db.prepare("DELETE FROM citations WHERE message_id = ?");
  for (const { id } of msgIds) {
    redact.run(id);
    delCites.run(id);
  }
  return msgIds.length;
}

/**
 * With WAL journaling, deleted rows can linger in the -wal file until a checkpoint.
 * Checkpoint + truncate after deletions so deleted content is gone from disk too.
 */
export function checkpoint() {
  try {
    // FTS5 keeps deleted terms in old index segments until they are merged; optimize purges them.
    db.exec("INSERT INTO chunks_fts(chunks_fts) VALUES('optimize')");
    db.pragma("wal_checkpoint(TRUNCATE)");
  } catch (e) {
    console.warn("[db] checkpoint failed", (e as Error).message);
  }
}
