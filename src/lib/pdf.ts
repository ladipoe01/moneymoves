/**
 * PDF statement parsing — runs ENTIRELY in the browser.
 *
 * The file is read with FileReader and parsed here in the page with
 * pdf.js. Nothing is fetched, posted or uploaded anywhere: there is no
 * /api endpoint that receives statement data, and this module makes no
 * network calls at all. (pdf.js runs in a Web Worker served from this
 * same site — the worker file is copied into public/ by postinstall —
 * so no third-party asset is involved.)
 *
 * PalmPay sends its statement as a PDF, so this is the format a
 * PalmPay user will actually have. The layout varies between banks,
 * so the parser is deliberately strict: it reads the table's header
 * row to learn the columns, rebuilds rows from the text positions,
 * and then checks the numbers against the running-balance column.
 * If the balance does not add up, the PDF is refused rather than
 * shown with wrong numbers — the user is asked for a CSV or Excel
 * export instead.
 */
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import {
  parseAmountCell,
  parseDateCell,
  parseStatementRows,
  type ParseResult,
  type ParsedRow,
} from "./csv";

interface Cell {
  x: number;
  endX: number;
  text: string;
}

interface Line {
  y: number;
  cells: Cell[];
  /** 0-based page index, so a row split across a page break stays visible. */
  page: number;
}

const HEADER_WORDS = /date|narration|description|details|particulars|debit|credit|balance|amount|type|direction/i;
const FOOTER_WORDS = /^\s*(page \d+|generated|please report|disclaimer|note:|this statement)/i;
/** Gap (points) between text fragments that marks a new table column. */
const COLUMN_GAP = 8;
/** Vertical tolerance (points) for items on the same printed line. */
const LINE_TOLERANCE = 2.5;

function isHeaderLine(line: Line): boolean {
  const words = line.cells.map((c) => c.text).join(" ");
  if (!HEADER_WORDS.test(words)) return false;
  const hasDate = line.cells.some((c) => /date/i.test(c.text));
  const hasMoney = line.cells.some((c) => /debit|credit|amount|balance/i.test(c.text));
  return hasDate && hasMoney;
}

function roleOf(headerText: string): string | null {
  const t = headerText.trim().toLowerCase();
  if (/^date|transaction.?date|value.?date|txn.?date|posting.?date|trans\.?\s*time|transaction.?time/.test(t)) return "date";
  if (/narration|description|details|particulars|remarks|memo/.test(t)) return "narration";
  if (/^type$|direction|dr\s*\/\s*cr|cr\s*\/\s*dr|debit.?credit/.test(t)) return "type";
  if (/^debit|withdrawal|money.?out/.test(t)) return "debit";
  if (/^credit|deposit|money.?in/.test(t)) return "credit";
  if (/balance/.test(t)) return "balance";
  if (/^amount|transaction.?amount/.test(t)) return "amount";
  return null;
}

/**
 * Group one page's text items into lines of cells, top of page first.
 * Fragments on one visual line can sit a fraction of a point apart
 * vertically (a header's money labels often sit 0.1pt below the rest),
 * so the y-first sort does NOT leave them in x order — a fragment
 * must never be glued onto whatever cell happens to precede it. Each
 * line's fragments are sorted by x first, then neighbours are merged
 * into a cell only when the next fragment starts just right of it.
 */
export function pageToLines(items: TextItem[], page = 0): Line[] {
  const cleaned = items.filter((it) => it.str.trim() !== "");
  // Sort by y (top first), then x (left first).
  cleaned.sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
  const lines: Line[] = [];
  for (const it of cleaned) {
    const x = it.transform[4];
    const y = it.transform[5];
    const w = it.width;
    let line = lines.find((l) => Math.abs(l.y - y) <= LINE_TOLERANCE);
    if (!line) {
      line = { y, cells: [], page };
      lines.push(line);
    }
    line.cells.push({ x, endX: x + w, text: it.str });
  }
  for (const line of lines) {
    line.cells.sort((a, b) => a.x - b.x);
    const merged: Cell[] = [];
    for (const cell of line.cells) {
      const last = merged[merged.length - 1];
      if (last && cell.x - last.endX <= COLUMN_GAP) {
        // Same cell, next fragment: keep a space between words.
        const gap = cell.x - last.endX;
        if (gap > 1.5 && !last.text.endsWith(" ") && !cell.text.startsWith(" ")) last.text += " ";
        last.text += cell.text;
        last.endX = Math.max(last.endX, cell.endX);
      } else {
        merged.push({ ...cell });
      }
    }
    line.cells = merged;
  }
  return lines;
}

/**
 * A narration fragment: one printed line of a wrapped description,
 * with the page it sits on so a row split across a page break can
 * still be reassembled.
 */
interface Frag {
  page: number;
  y: number;
  text: string;
}

/** Gap (points) above which two narration lines belong to different rows. */
const ROW_GAP = 11;

interface DraftRow {
  page: number;
  y: number;
  row: string[];
  frags: Frag[];
}

/** A line that ends one statement section and starts another's title
 *  block: an account-type label, or a summary-block phrase. */
const SECTION_END =
  /^(wallet|savings|current|domiciliary)\s+account$|opening balance|closing balance|total debit|total credit|debit count|credit count/i;

/**
 * Turn PDF lines into statement rows (string arrays) using the header
 * row's column positions. The header row itself is kept as the first
 * row so the shared parser can read the column roles from it.
 *
 * A wrapped description straddles its date line — its head sits above
 * the date, its tail below it — and a row can straddle a page break
 * too. So narration lines are NOT appended to the row above as they
 * arrive: they are held until the next date line, then split between
 * the two rows it separates. On one page the split is the midpoint
 * between the two date lines (a description block is centred on its
 * date line); across a page break the split follows the line gaps —
 * a tail runs on from its date line in small steps, a new head starts
 * after a wider gap, and a tail spilling onto the next page sits
 * above a wider gap from the new row's head.
 * Returns null when no header row is found.
 */
export function linesToRows(lines: Line[]): string[][] | null {
  const headerIdx = lines.findIndex(isHeaderLine);
  if (headerIdx === -1) return null;
  const header = lines[headerIdx];
  // Column boundaries: midpoints between consecutive header starts.
  const starts = header.cells.map((c) => c.x);
  const roles = header.cells.map((c) => roleOf(c.text));
  const colCount = header.cells.length;
  const colOf = (cell: Cell): number => {
    let col = 0;
    for (let i = 1; i < colCount; i++) {
      if (cell.x >= (starts[i - 1] + starts[i]) / 2) col = i;
    }
    return col;
  };
  const dateCol = roles.indexOf("date");
  const narrationCol = roles.indexOf("narration");

  /** Cells of one line placed into the header's columns. */
  const place = (line: Line): string[] => {
    const row: string[] = new Array(colCount).fill("");
    for (const cell of line.cells) {
      const col = colOf(cell);
      row[col] = row[col] ? `${row[col]} ${cell.text}` : cell.text;
    }
    return row;
  };
  const isDateLine = (line: Line): boolean => {
    if (dateCol === -1) return false;
    const row = place(line);
    return !!row[dateCol] && parseDateCell(row[dateCol]) !== null;
  };

  const drafts: DraftRow[] = [];
  /** Narration fragments held since the last date line, in order. */
  let pending: Frag[] = [];

  /** Split held fragments between the previous row and the new one. */
  const flushPending = (next: DraftRow | null): void => {
    if (pending.length === 0) return;
    const prev = drafts.length > 0 ? drafts[drafts.length - 1] : null;
    if (!prev) {
      // Before the first row: the head of the first row.
      if (next) next.frags.push(...pending);
    } else if (!next) {
      // After the last row: its tail.
      prev.frags.push(...pending);
    } else if (prev.page === next.page) {
      // Same page: the midpoint between the two date lines splits them.
      const mid = (prev.y + next.y) / 2;
      for (const f of pending) (f.y > mid ? prev : next).frags.push(f);
    } else {
      // Page break between the rows: follow the line gaps.
      const onPrev = pending.filter((f) => f.page === prev.page).sort((a, b) => b.y - a.y);
      const onNext = pending.filter((f) => f.page === next.page).sort((a, b) => a.y - b.y);
      // Tail run on the old page: contiguous from prev.y downward.
      let cur = prev.y;
      let i = 0;
      while (i < onPrev.length && cur - onPrev[i].y <= ROW_GAP) {
        prev.frags.push(onPrev[i]);
        cur = onPrev[i].y;
        i++;
      }
      for (; i < onPrev.length; i++) next.frags.push(onPrev[i]);
      // Head run on the new page: contiguous up to next.y.
      cur = next.y;
      let j = 0;
      while (j < onNext.length && onNext[j].y - cur <= ROW_GAP) {
        next.frags.push(onNext[j]);
        cur = onNext[j].y;
        j++;
      }
      for (; j < onNext.length; j++) prev.frags.push(onNext[j]);
      // Fragments on pages between the two (a page with no date lines)
      // lead into the new row.
      for (const f of pending) {
        if (f.page > prev.page && f.page < next.page) next.frags.push(f);
      }
    }
    pending = [];
  };

  for (const line of lines.slice(headerIdx + 1)) {
    const joined = line.cells.map((c) => c.text).join(" ");
    if (FOOTER_WORDS.test(joined)) continue;
    if (isHeaderLine(line)) continue;
    // The next section's title block starts here: stop this section.
    if (SECTION_END.test(joined)) break;
    // Its label line can carry the period on the same line ("Wallet
    // Account | Period: ..."), which SECTION_END does not match — but
    // the label sits in the date column, so test that cell directly.
    // Stopping here keeps the title block out of the last row's
    // narration (its "Period:" fragment would otherwise be appended).
    if (dateCol !== -1) {
      const dateCell = place(line)[dateCol] ?? "";
      if (ACCOUNT_LABEL.test(dateCell.trim())) break;
    }
    if (isDateLine(line)) {
      const draft: DraftRow = { page: line.page, y: line.y, row: place(line), frags: [] };
      flushPending(draft);
      drafts.push(draft);
      continue;
    }
    if (narrationCol !== -1) {
      const text = place(line)[narrationCol].trim();
      if (text) pending.push({ page: line.page, y: line.y, text });
    }
  }
  flushPending(null);

  const rows: string[][] = [header.cells.map((c) => c.text)];
  for (const d of drafts) {
    if (narrationCol !== -1) {
      const parts = [{ page: d.page, y: d.y, text: d.row[narrationCol] }, ...d.frags];
      // Document order: page first, then top of page first.
      parts.sort((a, b) => a.page - b.page || b.y - a.y);
      d.row[narrationCol] = parts.map((p) => p.text.trim()).filter(Boolean).join(" ");
    }
    rows.push(d.row);
  }
  return rows;
}

/** One account's table inside a PDF: its rows, plus the account label
 *  read from the title block above its header. */
export interface PdfSection {
  name: string;
  rows: string[][];
}

/** Account-type label for a section: the label above its header
 *  ("Wallet Account", "Savings Account"), else "Account N". The label
 *  often shares its line with the period ("Wallet Account | Period:
 *  ..."), so each CELL is tested, not the whole joined line. */
const ACCOUNT_LABEL = /^(wallet|savings|current|domiciliary)\s+account/i;

function sectionName(lines: Line[], headerIdx: number, sectionNo: number): string {
  for (let i = headerIdx - 1; i >= 0; i--) {
    if (isHeaderLine(lines[i])) break;
    for (const cell of lines[i].cells) {
      const m = cell.text.trim().match(ACCOUNT_LABEL);
      if (m) return m[0];
    }
  }
  return `Account ${sectionNo}`;
}

/**
 * Split a PDF's lines into one table per header row. A statement file
 * can hold several accounts (a wallet and a savings ledger, for
 * example), each with its own header — merging them would mix two
 * accounts' money into one story.
 */
export function linesToSections(lines: Line[]): PdfSection[] {
  const headerIdxs = lines.map((l, i) => (isHeaderLine(l) ? i : -1)).filter((i) => i >= 0);
  if (headerIdxs.length === 0) return [];
  const sections: PdfSection[] = [];
  for (let s = 0; s < headerIdxs.length; s++) {
    const start = headerIdxs[s];
    const end = s + 1 < headerIdxs.length ? headerIdxs[s + 1] : lines.length;
    const rows = linesToRows(lines.slice(start, end));
    if (rows) sections.push({ name: sectionName(lines, start, s + 1), rows });
  }
  return sections;
}

/** Positional fallback when a PDF has no readable header row.
 *
 * The columns are inferred from the x positions of cells on date
 * lines (a column's cells all start at the same x), then each line's
 * cells are placed into those columns — so a row with an empty debit
 * or credit cell keeps its other amounts in the right column instead
 * of shifting left. (Reading cells by position, without placing them,
 * put the balance in the credit slot and the credit in the debit slot
 * whenever one side was empty, which is every row.) Wrapped narrations
 * are held like in linesToRows — a description's head sits above its
 * date line, so it must not land on the row above.
 */
function linesToRowsFallback(lines: Line[]): string[][] {
  interface FRow {
    cells: string[];
    page: number;
    y: number;
    parts: Frag[];
  }
  const isDateLine = (line: Line): boolean =>
    line.cells.length > 0 && parseDateCell(line.cells[0].text) !== null;
  const dateLines = lines.filter(isDateLine);
  if (dateLines.length === 0) return [];

  // Column starts: cluster the x positions of cells on date lines.
  const xs = dateLines.flatMap((l) => l.cells.map((c) => c.x)).sort((a, b) => a - b);
  const starts: number[] = [];
  for (const x of xs) {
    const last = starts[starts.length - 1];
    if (last === undefined || x - last > COLUMN_GAP) starts.push(x);
    // A column's cells start within a point or two of each other; a new
    // column starts much further right. (starts[] holds each cluster's
    // first x, so a later cell in the same cluster is within COLUMN_GAP
    // of the cluster's start only when the cluster is tight — amounts
    // are left-aligned, so it is.)
  }
  const colCount = starts.length;
  const colOf = (cell: Cell): number => {
    let col = 0;
    for (let i = 1; i < colCount; i++) {
      if (cell.x >= (starts[i - 1] + starts[i]) / 2) col = i;
    }
    return col;
  };
  /** Cells of one line placed into the inferred columns. */
  const place = (line: Line): string[] => {
    const row: string[] = new Array(colCount).fill("");
    for (const cell of line.cells) {
      const col = colOf(cell);
      row[col] = row[col] ? `${row[col]} ${cell.text}` : cell.text;
    }
    return row;
  };
  // Narration column: the most text-heavy column that is not the date
  // column (the leftmost cluster). Amount and date columns score zero
  // because their cells parse as amounts or dates.
  let narrationCol = -1;
  let bestText = 0;
  for (let c = 1; c < colCount; c++) {
    let text = 0;
    for (const l of dateLines) {
      const cell = place(l)[c].trim();
      if (cell && parseAmountCell(cell) === null && parseDateCell(cell) === null) text++;
    }
    if (text > bestText) {
      bestText = text;
      narrationCol = c;
    }
  }

  const built: FRow[] = [];
  let pending: Frag[] = [];

  /** Split held lines between the last row and the new date line. */
  const flush = (next: FRow | null): void => {
    if (pending.length === 0) return;
    const prev = built.length > 0 ? built[built.length - 1] : null;
    if (!prev) {
      if (next) next.parts.push(...pending);
    } else if (!next) {
      prev.parts.push(...pending);
    } else if (prev.page === next.page) {
      const mid = (prev.y + next.y) / 2;
      for (const f of pending) (f.y > mid ? prev : next).parts.push(f);
    } else {
      const onPrev = pending.filter((f) => f.page === prev.page).sort((a, b) => b.y - a.y);
      const onNext = pending.filter((f) => f.page === next.page).sort((a, b) => a.y - b.y);
      let cur = prev.y;
      let i = 0;
      while (i < onPrev.length && cur - onPrev[i].y <= ROW_GAP) {
        prev.parts.push(onPrev[i]);
        cur = onPrev[i].y;
        i++;
      }
      for (; i < onPrev.length; i++) next.parts.push(onPrev[i]);
      cur = next.y;
      let j = 0;
      while (j < onNext.length && onNext[j].y - cur <= ROW_GAP) {
        next.parts.push(onNext[j]);
        cur = onNext[j].y;
        j++;
      }
      for (; j < onNext.length; j++) prev.parts.push(onNext[j]);
      for (const f of pending) {
        if (f.page > prev.page && f.page < next.page) next.parts.push(f);
      }
    }
    pending = [];
  };

  for (const line of lines) {
    const cells = line.cells.map((c) => c.text);
    if (cells.length === 0) continue;
    if (FOOTER_WORDS.test(cells.join(" "))) continue;
    if (SECTION_END.test(cells.join(" "))) break;
    if (isDateLine(line)) {
      const placed = place(line);
      const row: FRow = {
        cells: placed,
        page: line.page,
        y: line.y,
        parts: [{ page: line.page, y: line.y, text: narrationCol !== -1 ? placed[narrationCol] ?? "" : "" }],
      };
      flush(row);
      built.push(row);
      continue;
    }
    if (narrationCol !== -1) {
      const text = place(line)[narrationCol].trim();
      if (text) pending.push({ page: line.page, y: line.y, text });
    }
  }
  flush(null);
  return built.map((r) => {
    const parts = [...r.parts].sort((a, b) => a.page - b.page || b.y - a.y);
    if (narrationCol !== -1) {
      r.cells[narrationCol] = parts.map((p) => p.text.trim()).filter(Boolean).join(" ");
    }
    return r.cells;
  });
}

const UNRELIABLE_NOTE =
  "We could open that PDF, but the numbers didn't add up against the balance column, so we won't guess. Export the same statement as CSV or Excel (.xlsx) and upload that instead.";

/** One account inside a PDF, parsed. */
export interface PdfSectionResult {
  name: string;
  result: ParseResult;
}

/** A PDF parse result, plus the per-account sections when the file
 *  holds more than one account. */
export type PdfParseResult = ParseResult & {
  sections?: PdfSectionResult[];
};

/**
 * Integrity check for one parsed section: the running balance must
 * follow the amounts. Two signals, because real statements break the
 * naive one in two different ways:
 *
 *  - Step rate (swap-tolerant): most balance steps should equal the
 *    row's amount, allowing an ADJACENT pair to be transposed. Banks
 *    often list a debit before the funding credit that pays for it,
 *    while the balance column reflects the credit first — so a lone
 *    step fails, but the pair reconciles. A misread column (debit and
 *    credit swapped, the wrong column read as balance, a balance
 *    shifted a row) reconciles almost no steps at all, even in pairs.
 *    Bar: at least half the rows must reconcile. Measured on real
 *    files: correct parses score 0.70–1.00, misreads score 0.00–0.01,
 *    a single wrong balance in a 4-row file scores 0.33.
 *  - Cumulative drift: the balance must not wander far from what the
 *    amounts predict, however the rows are ordered. Drift is measured
 *    from the first balance point, so a displaced row only moves it
 *    by that row's amount, while a systematic error (a misread large
 *    amount, a dropped block) moves it by the error. Bar: worst drift
 *    25% of total volume, final drift 20% — deliberately loose, so a
 *    small file with one large swapped pair (which can drift 10% on
 *    its own) is not refused. Measured: correct parses stay under
 *    4.1% / 4.0% (an OPay savings ledger's internal-pocket gap is the
 *    worst seen). The step rate above is the primary guard; drift is
 *    the backstop for gross divergence.
 *
 * Either signal failing refuses the section — the numbers did not add
 * up, so no story is offered. The check is order-tolerant, not
 * blind: it still refuses genuinely broken PDFs.
 */
function checkBalance(result: ParseResult, table: string[][]): ParseResult {
  if (!result.map || result.map.balance === -1 || result.rows.length < 3) return result;
  const rows = result.rows;
  const map = result.map;
  const bal = (r: ParsedRow): number | null =>
    parseAmountCell(r.raw[map.balance] ?? "");

  // Swap-tolerant step rate, counted in rows.
  let checkedRows = 0;
  let matchedRows = 0;
  let i = 1;
  while (i < rows.length) {
    const prev = bal(rows[i - 1]);
    const cur = bal(rows[i]);
    if (prev === null || cur === null) {
      i++;
      continue;
    }
    checkedRows++;
    if (Math.abs(cur - prev - rows[i].amount) < 0.01) {
      matchedRows++;
      i++;
      continue;
    }
    // Adjacent transposition: this row carries the post-pair balance
    // and the next row carries the mid-pair balance.
    const nxt = rows[i + 1];
    if (nxt) {
      const nxtBal = bal(nxt);
      if (
        nxtBal !== null &&
        Math.abs(cur - prev - rows[i].amount - nxt.amount) < 0.01 &&
        Math.abs(nxtBal - prev - nxt.amount) < 0.01
      ) {
        matchedRows += 2;
        checkedRows++;
        i += 2;
        continue;
      }
    }
    i++;
  }
  const stepRate = checkedRows === 0 ? 1 : matchedRows / checkedRows;

  // Cumulative drift from the first balance point, as a fraction of
  // total absolute volume (the file's own scale).
  let volume = 0;
  let cum = 0;
  let baseBal: number | null = null;
  let baseCum = 0;
  let maxDrift = 0;
  let finalDrift = 0;
  for (const r of rows) {
    volume += Math.abs(r.amount);
    cum += r.amount;
    const b = bal(r);
    if (b === null) continue;
    if (baseBal === null) {
      baseBal = b;
      baseCum = cum;
      continue;
    }
    const drift = Math.abs(b - baseBal - (cum - baseCum));
    if (drift > maxDrift) maxDrift = drift;
    finalDrift = drift;
  }
  const maxDriftFrac = volume > 0 ? maxDrift / volume : 0;
  const finalDriftFrac = volume > 0 ? finalDrift / volume : 0;

  if (checkedRows >= 2 && (stepRate < 0.5 || maxDriftFrac > 0.25 || finalDriftFrac > 0.2)) {
    return {
      rows: [],
      map: null,
      autoDetected: true,
      notes: [UNRELIABLE_NOTE],
      skipped: result.rows.length,
      refused: true,
      tableRows: table,
    };
  }
  return result;
}

/** Parse a statement PDF (ArrayBuffer from FileReader) into rows.
 *  Never throws on bad input — an unreadable file returns empty rows
 *  plus notes. A file holding several accounts comes back as sections;
 *  the top-level fields describe the largest section, for callers that
 *  only read one. */
export async function parseStatementPdf(data: ArrayBuffer): Promise<PdfParseResult> {
  // Node (tests): pdf.js runs on the main thread. Browser: the worker
  // file is copied into public/ by the postinstall script.
  const params: Parameters<typeof pdfjsLib.getDocument>[0] = { data };
  if (typeof window === "undefined") {
    (params as Record<string, unknown>).disableWorker = true;
  } else {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  let doc;
  try {
    doc = await pdfjsLib.getDocument(params).promise;
  } catch {
    return {
      rows: [],
      map: null,
      autoDetected: true,
      notes: ["We couldn't open that PDF. Check it is a bank statement PDF and try again."],
      skipped: 0,
    };
  }
  const allLines: Line[] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      allLines.push(
        ...pageToLines(tc.items.filter((it): it is TextItem => "str" in it), p - 1),
      );
    }
  } catch {
    return {
      rows: [],
      map: null,
      autoDetected: true,
      notes: ["We couldn't read the text in that PDF. A scanned statement (a photo of a page) has no text to read — export a CSV or Excel (.xlsx) instead."],
      skipped: 0,
    };
  }

  const sections = linesToSections(allLines);
  if (sections.length === 0) {
    const table = linesToRowsFallback(allLines);
    if (table.length === 0) {
      return {
        rows: [],
        map: null,
        autoDetected: true,
        notes: [
          "We couldn't find a transaction table in that PDF. Export the same statement as CSV or Excel (.xlsx) and upload that instead.",
        ],
        skipped: 0,
      };
    }
    const result = parseStatementRows(table);
    if (result.rows.length === 0) {
      return {
        ...result,
        tableRows: table,
        notes: [
          ...result.notes,
          "Export the same statement as CSV or Excel (.xlsx) and upload that instead.",
        ],
      };
    }
    const checked = checkBalance(result, table);
    return {
      ...checked,
      tableRows: table,
      notes: checked.refused
        ? checked.notes
        : [...checked.notes, "Read from your PDF — all in your browser, nothing uploaded."],
    };
  }

  // Parse every section; each keeps its own rows, map and balance check.
  const parsed: PdfSectionResult[] = sections.map((s) => {
    let result = parseStatementRows(s.rows);
    if (result.rows.length === 0) {
      result = {
        ...result,
        notes: [...result.notes, "Export the same statement as CSV or Excel (.xlsx) and upload that instead."],
      };
    }
    return { name: s.name, result: { ...checkBalance(result, s.rows), tableRows: s.rows } };
  });
  const good = parsed.filter((s) => s.result.rows.length > 0);
  const best =
    good.length > 0
      ? [...good].sort((a, b) => b.result.rows.length - a.result.rows.length)[0]
      : [...parsed].sort((a, b) => b.result.rows.length - a.result.rows.length)[0];
  return {
    ...best.result,
    tableRows: best.result.tableRows,
    sections: parsed,
    notes: best.result.refused
      ? best.result.notes
      : [...best.result.notes, "Read from your PDF — all in your browser, nothing uploaded."],
  };
}
