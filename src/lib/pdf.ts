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
} from "./csv";

interface Cell {
  x: number;
  endX: number;
  text: string;
}

interface Line {
  y: number;
  cells: Cell[];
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
  if (/^date|transaction.?date|value.?date|txn.?date|posting.?date/.test(t)) return "date";
  if (/narration|description|details|particulars|remarks|memo/.test(t)) return "narration";
  if (/^type$|direction|dr\s*\/\s*cr|cr\s*\/\s*dr|debit.?credit/.test(t)) return "type";
  if (/^debit|withdrawal|money.?out/.test(t)) return "debit";
  if (/^credit|deposit|money.?in/.test(t)) return "credit";
  if (/balance/.test(t)) return "balance";
  if (/^amount|transaction.?amount/.test(t)) return "amount";
  return null;
}

/** Group one page's text items into lines of cells, top of page first. */
export function pageToLines(items: TextItem[]): Line[] {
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
      line = { y, cells: [] };
      lines.push(line);
    }
    const text = it.str;
    const last = line.cells[line.cells.length - 1];
    if (last && x - last.endX <= COLUMN_GAP) {
      // Same cell, next fragment: keep a space between words.
      const gap = x - last.endX;
      if (gap > 1.5 && !last.text.endsWith(" ") && !text.startsWith(" ")) last.text += " ";
      last.text += text;
      last.endX = Math.max(last.endX, x + w);
    } else {
      line.cells.push({ x, endX: x + w, text });
    }
  }
  return lines;
}

/**
 * Turn PDF lines into statement rows (string arrays) using the header
 * row's column positions. The header row itself is kept as the first
 * row so the shared parser can read the column roles from it.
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

  const rows: string[][] = [header.cells.map((c) => c.text)];
  let lastRow: string[] | null = null;
  for (const line of lines.slice(headerIdx + 1)) {
    const joined = line.cells.map((c) => c.text).join(" ");
    if (FOOTER_WORDS.test(joined)) continue;
    const row: string[] = new Array(colCount).fill("");
    for (const cell of line.cells) row[colOf(cell)] = row[colOf(cell)] ? `${row[colOf(cell)]} ${cell.text}` : cell.text;
    const dateCol = roles.indexOf("date");
    const dateText = dateCol === -1 ? "" : row[dateCol];
    if (dateText && parseDateCell(dateText)) {
      rows.push(row);
      lastRow = row;
      continue;
    }
    // No date on this line: a wrapped narration continues the row above.
    const narrationCol = roles.indexOf("narration");
    if (lastRow && narrationCol !== -1 && row[narrationCol]) {
      lastRow[narrationCol] = `${lastRow[narrationCol]} ${row[narrationCol]}`.trim();
      continue;
    }
    // A line that is neither a row nor a continuation is ignored
    // (titles, account lines, page footers).
  }
  return rows;
}

/** Positional fallback when a PDF has no readable header row: the first
 *  cell is the date, the trailing numeric cells are the money columns. */
function linesToRowsFallback(lines: Line[]): string[][] {
  const rows: string[][] = [];
  let lastRow: string[] | null = null;
  for (const line of lines) {
    const cells = line.cells.map((c) => c.text);
    if (cells.length === 0) continue;
    if (FOOTER_WORDS.test(cells.join(" "))) continue;
    if (parseDateCell(cells[0])) {
      rows.push(cells);
      lastRow = cells;
      continue;
    }
    if (lastRow && cells.length === 1) {
      lastRow[1] = lastRow[1] ? `${lastRow[1]} ${cells[0]}` : cells[0];
    }
  }
  return rows;
}

const UNRELIABLE_NOTE =
  "We could open that PDF, but the numbers didn't add up against the balance column, so we won't guess. Export the same statement as CSV or Excel (.xlsx) and upload that instead.";

/** Parse a statement PDF (ArrayBuffer from FileReader) into rows.
 *  Never throws on bad input — an unreadable file returns empty rows
 *  plus notes. */
export async function parseStatementPdf(data: ArrayBuffer): Promise<ParseResult> {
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
        ...pageToLines(tc.items.filter((it): it is TextItem => "str" in it)),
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

  let table = linesToRows(allLines);
  if (!table || table.length === 0) table = linesToRowsFallback(allLines);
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

  // Integrity check: the running balance must move by each row's amount.
  // If it doesn't, the columns were misread — refuse, don't guess.
  if (result.map && result.map.balance !== -1 && result.rows.length >= 3) {
    let checked = 0;
    let matched = 0;
    for (let i = 1; i < result.rows.length; i++) {
      const prev = parseAmountCell(result.rows[i - 1].raw[result.map.balance] ?? "");
      const cur = parseAmountCell(result.rows[i].raw[result.map.balance] ?? "");
      if (prev === null || cur === null) continue;
      checked++;
      if (Math.abs(cur - prev - result.rows[i].amount) < 0.01) matched++;
    }
    if (checked >= 2 && matched / checked < 0.7) {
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
  }

  return {
    ...result,
    tableRows: table,
    notes: [...result.notes, "Read from your PDF — all in your browser, nothing uploaded."],
  };
}
