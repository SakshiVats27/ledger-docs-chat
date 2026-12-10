/**
 * Turns an uploaded file into plain text per page.
 *
 * PDFs: we rebuild lines from text positions instead of using a naive text dump, and
 * mark large horizontal gaps as " | ". That keeps table rows on one line with their cells
 * separated, so "Q3 | 4.2 | 5.1" stays together and the model can read the row.
 */
export type ParsedPage = { page: number | null; text: string };
export type ParsedDoc = { pages: ParsedPage[]; pageCount: number | null; warnings: string[] };

export class ParseError extends Error {}

const SUPPORTED = {
  pdf: ["application/pdf"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  text: ["text/plain", "text/markdown", "text/csv", "text/x-markdown"],
};

export function detectKind(filename: string, mime: string, buf: Buffer): "pdf" | "docx" | "text" | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  // Trust magic bytes over the declared type.
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (buf[0] === 0x50 && buf[1] === 0x4b && (ext === "docx" || SUPPORTED.docx.includes(mime))) return "docx";
  if (["txt", "md", "markdown", "csv"].includes(ext) || SUPPORTED.text.includes(mime)) {
    // Reject binaries renamed to .txt
    if (buf.subarray(0, 4096).includes(0)) return null;
    return "text";
  }
  return null;
}

export async function parseFile(filename: string, mime: string, buf: Buffer, maxPages: number): Promise<ParsedDoc> {
  const kind = detectKind(filename, mime, buf);
  if (kind === "pdf") return parsePdf(buf, maxPages);
  if (kind === "docx") return parseDocx(buf);
  if (kind === "text") {
    const text = buf.toString("utf8").replace(/^﻿/, "");
    const isCsv = filename.toLowerCase().endsWith(".csv");
    return { pages: [{ page: null, text: isCsv ? csvToRows(text) : text }], pageCount: null, warnings: [] };
  }
  throw new ParseError("Unsupported file type. Upload a PDF, DOCX, TXT, MD or CSV file.");
}

// ---------------------------------------------------------------- PDF

type Item = { str: string; x: number; y: number; w: number; size: number };

export async function parsePdf(buf: Buffer, maxPages: number): Promise<ParsedDoc> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(buf),
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    if (/password/i.test(msg)) throw new ParseError("This PDF is password-protected. Remove the password and upload again.");
    throw new ParseError("This PDF could not be read. It may be damaged.");
  }

  const warnings: string[] = [];
  if (doc.numPages > maxPages) {
    await task.destroy();
    throw new ParseError(`This PDF has ${doc.numPages} pages; the limit is ${maxPages}.`);
  }

  const pages: ParsedPage[] = [];
  const emptyPages: number[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: Item[] = [];
    for (const raw of content.items as unknown as Array<Record<string, unknown>>) {
      if (typeof raw.str !== "string" || !Array.isArray(raw.transform)) continue;
      const t = raw.transform as number[];
      const size = Math.hypot(t[2], t[3]) || Number(raw.height) || 10;
      items.push({ str: raw.str, x: t[4], y: t[5], w: Number(raw.width) || 0, size });
    }
    const text = itemsToText(items);
    if (text.replace(/\s/g, "").length < 20) emptyPages.push(p);
    pages.push({ page: p, text });
    page.cleanup();
  }
  await task.destroy();

  if (emptyPages.length === doc.numPages) {
    throw new ParseError(
      "No text could be extracted. This looks like a scanned PDF (images only). OCR is not supported yet."
    );
  }
  if (emptyPages.length > 0) {
    warnings.push(
      `${emptyPages.length} page(s) had no readable text (likely scanned images or charts): ${compactRanges(emptyPages)}. ` +
        "Questions about those pages cannot be answered."
    );
  }
  return { pages, pageCount: doc.numPages, warnings };
}

/** Rebuild reading-order lines from positioned text items. Exported for tests. */
export function itemsToText(items: Item[]): string {
  // pdf.js inserts synthetic whitespace items that span column gaps; drop them and
  // measure the real gap between text runs instead (otherwise tables collapse to prose).
  const visible = items.filter((i) => i.str.trim().length > 0);
  if (visible.length === 0) return "";
  // PDF y grows upwards: sort top-to-bottom, then left-to-right.
  visible.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: Item[][] = [];
  let current: Item[] = [];
  let lineY = visible[0].y;
  for (const it of visible) {
    const tol = Math.max(2, 0.45 * it.size);
    if (current.length && Math.abs(it.y - lineY) > tol) {
      lines.push(current);
      current = [];
    }
    if (!current.length) lineY = it.y;
    current.push(it);
  }
  if (current.length) lines.push(current);

  const out: string[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    let s = "";
    let prev: Item | null = null;
    for (const it of line) {
      if (prev) {
        const gap = it.x - (prev.x + prev.w);
        const size = Math.max(prev.size, it.size);
        if (gap > Math.max(size * 1.6, 9)) s = s.replace(/\s+$/, "") + " | ";
        else if (gap > size * 0.12 && !s.endsWith(" ") && !it.str.startsWith(" ")) s += " ";
      }
      s += it.str;
      prev = it;
    }
    const clean = s.replace(/[ \t]+/g, " ").replace(/(\s*\|\s*)+/g, " | ").trim().replace(/^\|\s*|\s*\|$/g, "");
    if (clean) out.push(clean);
  }
  return out.join("\n");
}

function compactRanges(nums: number[]): string {
  const parts: string[] = [];
  let start = nums[0];
  let prev = nums[0];
  for (let i = 1; i <= nums.length; i++) {
    const n = nums[i];
    if (n === prev + 1) {
      prev = n;
      continue;
    }
    parts.push(start === prev ? `p${start}` : `p${start}-${prev}`);
    start = prev = n;
  }
  return parts.slice(0, 12).join(", ") + (parts.length > 12 ? ", ..." : "");
}

// ---------------------------------------------------------------- DOCX

async function parseDocx(buf: Buffer): Promise<ParsedDoc> {
  const mammoth = (await import("mammoth")).default;
  let html: string;
  try {
    ({ value: html } = await mammoth.convertToHtml({ buffer: buf }));
  } catch {
    throw new ParseError("This Word document could not be read. It may be damaged or not a .docx file.");
  }
  const text = htmlToText(html);
  if (!text.trim()) throw new ParseError("This Word document has no text.");
  // DOCX has no fixed pages; citations point to the section heading instead.
  return { pages: [{ page: null, text }], pageCount: null, warnings: [] };
}

/** Minimal HTML → text that keeps table rows as "a | b | c" lines. Exported for tests. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<\/(td|th)>\s*/gi, " | ")
      .replace(/<\/tr>/gi, "\n")
      .replace(/<h([1-6])[^>]*>/gi, (_m, l) => "\n" + "#".repeat(Number(l)) + " ")
      .replace(/<(br|\/p|\/h[1-6]|\/li|\/table)[^>]*>/gi, "\n")
      .replace(/<li[^>]*>/gi, "- ")
      .replace(/<[^>]+>/g, "")
  )
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").replace(/\s*\|\s*$/, "").trim())
    .filter((l, i, arr) => l || (arr[i - 1] ?? "") !== "")
    .join("\n")
    .trim();
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}

function csvToRows(text: string): string {
  // Simple CSV → "a | b | c" (handles quoted fields with commas).
  return text
    .split(/\r?\n/)
    .map((line) => {
      const cells: string[] = [];
      let cur = "";
      let q = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"' && line[i + 1] === '"' && q) {
          cur += '"';
          i++;
        } else if (c === '"') q = !q;
        else if (c === "," && !q) {
          cells.push(cur.trim());
          cur = "";
        } else cur += c;
      }
      cells.push(cur.trim());
      return cells.join(" | ");
    })
    .filter((l) => l.replace(/[|\s]/g, ""))
    .join("\n");
}
