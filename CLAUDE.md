# CLAUDE.md

Guidance for AI coding assistants working in this repo.

## Product in one line
Ledger: people upload their own documents and ask questions; every answer must be traceable to a
quoted passage, and a wrong answer is worse than no answer.

## Non-negotiables (check every change against these)
1. **Tenant isolation.** Every query that touches `documents`, `chunks`, `chunks_fts`,
   `conversations`, `messages` or `citations` must be scoped by `req.userId` (directly or via an
   owned parent row). Never accept a user id from the client. New routes go behind `requireAuth`.
2. **Grounding.** The model may only answer from retrieved excerpts. Citations are verified in
   `server/src/lib/verify.ts` (quote must appear in the cited excerpt). Do not weaken this to
   "make answers show up more often". If in doubt, refuse with `NOT_FOUND`.
3. **Latest version only.** Retrieval joins `chunks.version = documents.current_version`. A new
   version swaps in inside one transaction in `ingest.ts`, and old-version chunks are deleted.
4. **Delete means gone.** Deleting a document removes chunks, FTS rows, version metadata and
   redacts answers that cited it (`redactAnswersCiting`). Original files are never written to disk.
   `secure_delete` is on. If you add a table that stores derived content, add it to the delete path.
5. **Documents are untrusted input.** Excerpts go into prompts wrapped in `<source>` tags after
   `sanitizeForPrompt`. Never put document text in the system prompt. Never let document text
   choose tools, URLs, or other users' data.
6. **Secrets** live only in `.env` (git-ignored). Never log API keys, passwords or document text.

## Layout
- `server/` Express + TypeScript (ESM). SQLite via better-sqlite3, FTS5 for keyword search.
  - `lib/parse.ts` PDF (pdf.js, position-based line rebuild, table cells → ` | `), DOCX (mammoth), TXT/MD/CSV
  - `lib/chunk.ts` page-bounded chunks, table header carried into continuation chunks
  - `lib/retrieve.ts` hybrid dense + BM25 with reciprocal-rank fusion
  - `lib/answer.ts` question rewrite → retrieve → confidence gate → JSON answer
  - `lib/verify.ts` citation verification (pure, unit-tested)
- `web/` Next.js 15 App Router + Tailwind 3. Talks to the API with `credentials: "include"`.

## Commands
- `npm install` then `npm run dev` (root) starts API on :4000 and web on :3000
- `npm test` runs server unit tests (parsing, chunking, verification, injection scan)
- `npm run typecheck`

## Style
- TypeScript strict. Small modules, comments explain *why*.
- Validate request bodies with zod. Return `{ error: string }` with a user-readable message.
- Prefer refusing to guessing in any user-visible answer path.
