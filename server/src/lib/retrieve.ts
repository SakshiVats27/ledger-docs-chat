import { config } from "../config.js";
import { db } from "../db.js";
import { embed } from "./openai.js";

export type Retrieved = {
  chunkId: number;
  documentId: number;
  docName: string;
  version: number;
  page: number | null;
  text: string;
  similarity: number;
  keywordHit: boolean;
};

type Row = {
  id: number;
  document_id: number;
  page: number | null;
  text: string;
  embedding: Buffer;
  name: string;
  version: number;
};

const STOP = new Set(
  "a an and are as at be by can do does for from has have how i in is it its me my of on or our tell that the their there this to was what when where which who why will with you your about any all".split(" ")
);

export function ftsQuery(q: string): string | null {
  const tokens = (q.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.\-]*/gu) ?? [])
    .map((t) => t.replace(/[.\-]+$/, ""))
    .filter((t) => t.length > 1 && !STOP.has(t));
  if (!tokens.length) return null;
  return [...new Set(tokens)].slice(0, 16).map((t) => `"${t.replace(/"/g, "")}"`).join(" OR ");
}

/**
 * Hybrid search over ONLY this user's chunks of the CURRENT version of each document:
 * dense (embeddings, good for paraphrase) + BM25 (good for exact numbers, codes, names,
 * which matter a lot in tables), fused with reciprocal-rank fusion.
 */
export async function retrieve(userId: number, query: string, documentIds?: number[]) {
  const filter = documentIds?.length ? `AND c.document_id IN (${documentIds.map(() => "?").join(",")})` : "";
  const rows = db
    .prepare(
      `SELECT c.id, c.document_id, c.page, c.text, c.embedding, d.name, c.version
       FROM chunks c JOIN documents d ON d.id = c.document_id AND c.version = d.current_version
       WHERE c.user_id = ? AND d.user_id = ? ${filter}`
    )
    .all(userId, userId, ...(documentIds ?? [])) as Row[];
  if (!rows.length) return { results: [] as Retrieved[], bestSimilarity: 0 };

  const [qv] = await embed([query]);

  // Dense scores (vectors are unit length, so dot product = cosine similarity).
  const scored = rows.map((r) => {
    const v = new Float32Array(r.embedding.buffer, r.embedding.byteOffset, r.embedding.byteLength / 4);
    let dot = 0;
    const n = Math.min(v.length, qv.length);
    for (let i = 0; i < n; i++) dot += v[i] * qv[i];
    return { row: r, sim: dot };
  });
  const denseRank = [...scored].sort((a, b) => b.sim - a.sim);
  const bestSimilarity = denseRank[0]?.sim ?? 0;

  // Keyword scores, restricted to the same allowed chunk set.
  const allowed = new Map(rows.map((r) => [r.id, r]));
  const fq = ftsQuery(query);
  let kwIds: number[] = [];
  if (fq) {
    try {
      kwIds = (
        db
          .prepare("SELECT chunk_id FROM chunks_fts WHERE chunks_fts MATCH ? AND user_id = ? ORDER BY bm25(chunks_fts) LIMIT 50")
          .all(fq, userId) as { chunk_id: number }[]
      )
        .map((r) => Number(r.chunk_id))
        .filter((id) => allowed.has(id));
    } catch (e) {
      console.warn("[retrieve] fts query failed", (e as Error).message);
    }
  }

  const K = 60;
  const fused = new Map<number, number>();
  denseRank.slice(0, 50).forEach((s, i) => fused.set(s.row.id, (fused.get(s.row.id) ?? 0) + 1 / (K + i)));
  kwIds.forEach((id, i) => fused.set(id, (fused.get(id) ?? 0) + 1 / (K + i)));
  const simById = new Map(scored.map((s) => [s.row.id, s.sim]));
  const kwSet = new Set(kwIds.slice(0, 20));

  const results: Retrieved[] = [...fused.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, config.topK)
    .map(([id]) => {
      const r = allowed.get(id)!;
      return {
        chunkId: r.id,
        documentId: r.document_id,
        docName: r.name,
        version: r.version,
        page: r.page,
        text: r.text,
        similarity: simById.get(id) ?? 0,
        keywordHit: kwSet.has(id),
      };
    });

  return { results, bestSimilarity };
}
