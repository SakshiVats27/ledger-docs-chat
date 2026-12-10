import type { ParsedPage } from "./parse.js";

export type Chunk = { page: number | null; text: string; section: string | null };

const TARGET = 1100; // characters
const MAX = 1600;
const OVERLAP_LINES = 2;

const isRow = (l: string) => l.includes(" | ");
const isHeading = (l: string) =>
  /^#{1,6} /.test(l) || (l.length < 80 && /^[A-Z0-9][A-Z0-9 .,:&()\-/]{3,}$/.test(l) && /[A-Z]{3}/.test(l));

/**
 * Split each page into ~1100-char chunks on line boundaries (never mid-row), with a
 * small overlap. Chunks never span pages, so every citation has exactly one page.
 * When a table continues into a new chunk we repeat its header row, so a row like
 * "Q3 | 4.2 | 5.1" still means something when retrieved on its own.
 */
export function chunkPages(pages: ParsedPage[]): Chunk[] {
  const chunks: Chunk[] = [];
  let section: string | null = null;
  // A table that runs off the bottom of a page: its header is carried to the next page.
  let carriedHeader: string | null = null;

  for (const { page, text } of pages) {
    const lines = text.split("\n").flatMap((l) => splitLongLine(l.trim())).filter(Boolean);
    let buf: string[] = [];
    let size = 0;
    let added = 0; // lines added since the last flush (overlap lines do not count)
    let tableHeader: string | null = null;
    let chunkSection = section;
    const continuesTable = !!carriedHeader && lines.length > 0 && isRow(lines[0]) && lines[0] !== carriedHeader;
    if (continuesTable) {
      tableHeader = carriedHeader;
      const note = `[table continues from previous page; header: ${carriedHeader}]`;
      buf.push(note);
      size += note.length + 1;
    }

    const flush = () => {
      if (!buf.length) return;
      const body = buf.join("\n").trim();
      if (body.replace(/[|\s]/g, "").length >= 15) chunks.push({ page, text: body, section: chunkSection });
      // Overlap: carry the last lines into the next chunk for context.
      const tail = buf.slice(-OVERLAP_LINES).filter((l) => !l.startsWith("[table continues"));
      buf = [];
      size = 0;
      added = 0;
      const lastIsRow = tail.length > 0 && isRow(tail[tail.length - 1]);
      if (lastIsRow && tableHeader && !tail.includes(tableHeader)) {
        buf.push(`[table continues; header: ${tableHeader}]`);
        size += tableHeader.length + 30;
      }
      for (const l of tail) {
        buf.push(l);
        size += l.length + 1;
      }
      chunkSection = section;
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isHeading(line)) {
        // Start a new chunk at headings when the current one is reasonably full.
        if (size > TARGET * 0.5) flush();
        section = line.replace(/^#+ /, "").slice(0, 120);
        if (size === 0 || buf.length === 0) chunkSection = section;
      }
      if (isRow(line)) {
        const prev = lines[i - 1];
        const carried = i === 0 && continuesTable;
        if (!carried && (!prev || !isRow(prev))) tableHeader = line; // first row of a table
      } else {
        tableHeader = null;
      }
      if (size + line.length > MAX || (size > TARGET && !isRow(line))) flush();
      else if (size > TARGET * 1.3) flush();
      buf.push(line);
      size += line.length + 1;
      added++;
    }
    carriedHeader = lines.length > 0 && isRow(lines[lines.length - 1]) ? tableHeader : null;
    // Do not carry overlap across pages.
    if (added > 0) {
      const body = buf.join("\n").trim();
      if (body.replace(/[|\s]/g, "").length >= 15) chunks.push({ page, text: body, section: chunkSection });
    }
  }
  return chunks;
}

function splitLongLine(line: string): string[] {
  if (line.length <= MAX) return [line];
  // Very long lines (e.g. text files without newlines): split on sentence ends.
  const parts = line.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [line];
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    if ((cur + p).length > TARGET && cur) {
      out.push(cur.trim());
      cur = "";
    }
    cur += p;
    while (cur.length > MAX) {
      out.push(cur.slice(0, TARGET));
      cur = cur.slice(TARGET);
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** What we embed: the chunk plus where it came from, so "the 2023 policy" can match its title. */
export function embeddingInput(docName: string, c: Chunk): string {
  const where = [`Document: ${docName}`, c.page ? `Page ${c.page}` : null, c.section ? `Section: ${c.section}` : null]
    .filter(Boolean)
    .join(" | ");
  return `${where}\n${c.text}`;
}
