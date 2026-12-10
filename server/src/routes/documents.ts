import { createHash } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { config } from "../config.js";
import { checkpoint, db, deleteChunks, redactAnswersCiting } from "../db.js";
import { requireAuth } from "../lib/auth.js";
import { idParam, wrap } from "../lib/http.js";
import { enqueueIngest } from "../lib/ingest.js";
import { detectKind } from "../lib/parse.js";

export const documentsRouter = Router();
documentsRouter.use(requireAuth);

// Memory storage: the original file never touches disk, so there is nothing to forget to delete.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 1 } });

type DocRow = {
  id: number;
  name: string;
  current_version: number;
  status: string;
  error: string | null;
  page_count: number | null;
  chunk_count: number;
  summary: string | null;
  warnings: string;
  created_at: string;
  updated_at: string;
};

function present(d: DocRow) {
  const latest = db
    .prepare("SELECT version, status FROM document_versions WHERE document_id = ? ORDER BY version DESC LIMIT 1")
    .get(d.id) as { version: number; status: string } | undefined;
  return {
    id: d.id,
    name: d.name,
    currentVersion: d.current_version,
    // A newer version may be processing while the current one keeps answering.
    processingVersion: latest?.status === "processing" ? latest.version : null,
    status: d.status,
    error: d.error,
    pageCount: d.page_count,
    chunkCount: d.chunk_count,
    summary: d.summary ? JSON.parse(d.summary) : null,
    warnings: JSON.parse(d.warnings) as string[],
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

documentsRouter.get("/", (req, res) => {
  const rows = db.prepare("SELECT * FROM documents WHERE user_id = ? ORDER BY updated_at DESC").all(req.userId) as DocRow[];
  res.json({ documents: rows.map(present) });
});

function getOwned(userId: number, id: number) {
  return db.prepare("SELECT * FROM documents WHERE id = ? AND user_id = ?").get(id, userId) as DocRow | undefined;
}

documentsRouter.get("/:id", (req, res) => {
  const doc = getOwned(req.userId!, idParam(req.params.id));
  if (!doc) return res.status(404).json({ error: "Document not found" });
  const versions = db
    .prepare("SELECT version, filename, size_bytes AS sizeBytes, status, uploaded_at AS uploadedAt FROM document_versions WHERE document_id = ? ORDER BY version DESC")
    .all(doc.id);
  res.json({ document: { ...present(doc), versions } });
});

/**
 * Upload a new document, or a new version of an existing one (replaceDocumentId).
 * Uploading a file whose name matches an existing document returns 409 so the UI can ask
 * "new version or separate document?" instead of silently keeping two conflicting copies.
 */
documentsRouter.post(
  "/",
  upload.single("file"),
  wrap(async (req, res) => {
    const file = req.file;
    if (!file) return res.status(400).json({ error: "No file uploaded" });
    if (file.size === 0) return res.status(400).json({ error: "This file is empty. Please choose a file with content." });
    const { replaceDocumentId, asNew } = z
      .object({ replaceDocumentId: z.coerce.number().int().positive().optional(), asNew: z.enum(["true", "false"]).optional() })
      .parse(req.body);

    // Multer decodes names as latin1; restore UTF-8 names (e.g. "Prüfbericht.pdf").
    const filename = Buffer.from(file.originalname, "latin1").toString("utf8").replace(/[\\/\x00-\x1f]/g, "_").slice(0, 200);
    if (!detectKind(filename, file.mimetype, file.buffer)) {
      return res.status(415).json({ error: "Unsupported file type. Upload a PDF, DOCX, TXT, MD or CSV file." });
    }
    const sha256 = createHash("sha256").update(file.buffer).digest("hex");

    let doc: DocRow | undefined;
    if (replaceDocumentId) {
      doc = getOwned(req.userId!, replaceDocumentId);
      if (!doc) return res.status(404).json({ error: "Document not found" });
    } else if (asNew !== "true") {
      const same = db
        .prepare("SELECT * FROM documents WHERE user_id = ? AND name = ? COLLATE NOCASE")
        .get(req.userId, filename) as DocRow | undefined;
      if (same) {
        return res.status(409).json({
          code: "SAME_NAME",
          error: `You already have "${same.name}". Upload this as a new version of it?`,
          documentId: same.id,
        });
      }
    }

    if (doc) {
      const current = db
        .prepare("SELECT sha256 FROM document_versions WHERE document_id = ? AND version = ?")
        .get(doc.id, doc.current_version) as { sha256: string } | undefined;
      if (current?.sha256 === sha256) {
        return res.status(409).json({ code: "IDENTICAL", error: "This file is identical to the current version." });
      }
    }

    const { documentId, version } = db.transaction(() => {
      let id = doc?.id;
      if (!id) {
        id = Number(db.prepare("INSERT INTO documents (user_id, name) VALUES (?, ?)").run(req.userId, filename).lastInsertRowid);
      }
      const max = db.prepare("SELECT COALESCE(MAX(version), 0) AS v FROM document_versions WHERE document_id = ?").get(id) as { v: number };
      const v = max.v + 1;
      db.prepare(
        "INSERT INTO document_versions (document_id, version, filename, mime, size_bytes, sha256) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(id, v, filename, file.mimetype, file.size, sha256);
      // New docs show "processing"; for new versions the old version stays "ready" and answering.
      if (!doc) db.prepare("UPDATE documents SET status = 'processing' WHERE id = ?").run(id);
      else db.prepare("UPDATE documents SET error = NULL, updated_at = datetime('now') WHERE id = ?").run(id);
      return { documentId: id, version: v };
    })();

    enqueueIngest({ userId: req.userId!, documentId, version, filename, mime: file.mimetype, buffer: file.buffer });
    const row = getOwned(req.userId!, documentId)!;
    res.status(202).json({ document: present(row) });
  })
);

/**
 * Hard delete: chunks, keyword index, version history, and any answers that quoted it.
 * SQLite secure_delete overwrites the freed pages.
 */
documentsRouter.delete("/:id", (req, res) => {
  const id = idParam(req.params.id);
  const doc = getOwned(req.userId!, id);
  if (!doc) return res.status(404).json({ error: "Document not found" });
  const redacted = db.transaction(() => {
    deleteChunks(id);
    const n = redactAnswersCiting(id);
    db.prepare("DELETE FROM documents WHERE id = ? AND user_id = ?").run(id, req.userId);
    return n;
  })();
  checkpoint();
  res.json({ ok: true, redactedAnswers: redacted });
});
