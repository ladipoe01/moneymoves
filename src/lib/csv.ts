/**
 * Bank-statement CSV parsing — runs ENTIRELY in the browser.
 *
 * The file is read with FileReader and parsed here in the page. Nothing is
 * fetched, posted or uploaded anywhere: there is no /api endpoint that
 * receives statement data, and this module makes no network calls at all.
 *
 * Robustness targets (Nigerian bank exports — OPay, PalmPay, GTBank, Access,
 * Zenith and friends):
 *  - header or headerless files; auto-detect date / narration / debit /
 *    credit / balance columns by header name or by cell content
 *  - dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd, "12 Jan 2026" and "05-Jan-2026" dates
 *  - a Type / Direction column (Credit/Debit, CR/DR) that sets the sign of
 *    a single Amount column
 *  - ₦ / $ symbols, comma and space thousand separators, (1,000) negatives
 *  - quoted fields containing commas
 *  - if auto-detect fails, the caller can pass an explicit column map
 */

export interface ColumnMap {
  date: number;
  narration: number;
  debit: number;
  credit: number;
  /** -1 when the export has no separate balance column. */
  balance: number;
  /** -1 when the export has a single signed amount column instead of debit/credit. */
  amount: number;
  /** -1 when there is no Type/Direction column (Credit/Debit, CR/DR). */
  type: number;
}

export interface ParseResult {
  rows: ParsedRow[];
  /** Column indexes the parser settled on (auto or manual). */
  map: ColumnMap | null;
  /** True when the mapping was guessed rather than read from headers. */
  autoDetected: boolean;
  /** Human-readable notes about what was assumed, shown on the review step. */
  notes: string[];
  /** Rows skipped because they had no usable date or amount. */
  skipped: number;
  /** True when the file was read but refused: the numbers did not add
   *  up, so no story is offered. The note explains what to do instead. */
  refused?: boolean;
  /** The raw table rows behind this result (PDF path), so the manual
   *  column-map step can offer them when auto-detect fails. */
  tableRows?: string[][];
  /** Holder name / account number read from the title block above the
   *  header row (may be empty — not every export has a title block). */
  preamble?: Preamble;
  /** Index of the header row in the source rows, or -1 when there is no
   *  header row. Rows above it are the file's title block. */
  headerRow?: number;
}

export interface ParsedRow {
  date: Date;
  narration: string;
  /** Signed amount: +credit, −debit. */
  amount: number;
  hour: number | null;
  raw: string[];
}

import { extractPreamble, type Preamble } from "./internal";

/** Split CSV text into rows, honouring quoted fields and CRLF. */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, ""); // strip BOM
  // Bank exports commonly use commas, semicolons or tabs. Pick the
  // delimiter that appears most consistently outside quoted fields.
  const candidates = [",", ";", "\t"];
  const sample = clean.slice(0, 16000).split(/\r\n|\n|\r/).slice(0, 12);
  const counts = candidates.map((delimiter) => {
    let total = 0;
    for (const line of sample) {
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '"') {
          if (quoted && line[i + 1] === '"') i++;
          else quoted = !quoted;
        } else if (!quoted && line[i] === delimiter) {
          total++;
        }
      }
    }
    return total;
  });
  const best = Math.max(...counts);
  const delimiter = best > 0 ? candidates[counts.indexOf(best)] : ",";
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\r") {
      // handled by the \n that follows; lone \r also ends the row
      if (clean[i + 1] !== "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      }
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop fully-empty rows.
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8,
  sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10,
  dec: 11, december: 11,
};

/** Parse a date cell. Returns null when it is not a recognisable date. */
export function parseDateCell(raw: string): Date | null {
  const s = raw.trim();
  if (!s) return null;
  // yyyy-mm-dd or yyyy/mm/dd, optional time after it
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) {
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (isValidDate(d, +m[1], +m[2] - 1, +m[3])) return d;
    return null;
  }
  // dd/mm/yyyy or dd-mm-yyyy (Nigerian exports) — day first
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) {
    let year = +m[3];
    if (year < 100) year += 2000;
    const d = new Date(year, +m[2] - 1, +m[1]);
    if (isValidDate(d, year, +m[2] - 1, +m[1])) return d;
    return null;
  }
  // 12 Jan 2026 / Jan 12, 2026
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/);
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) {
    const d = new Date(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
    if (isValidDate(d, +m[3], MONTHS[m[2].toLowerCase()], +m[1])) return d;
  }
  // 05-Jan-2026 / 05/Jan/2026 — dd-Mon-yyyy, common on Nigerian statements
  m = s.match(/^(\d{1,2})[-/]([A-Za-z]{3,9})[-/](\d{2,4})/);
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) {
    let year = +m[3];
    if (year < 100) year += 2000;
    const d = new Date(year, MONTHS[m[2].toLowerCase()], +m[1]);
    if (isValidDate(d, year, MONTHS[m[2].toLowerCase()], +m[1])) return d;
  }
  m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS[m[1].toLowerCase()] !== undefined) {
    const d = new Date(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
    if (isValidDate(d, +m[3], MONTHS[m[1].toLowerCase()], +m[2])) return d;
  }
  // Bare Excel serial date (36526 = 2000-01-01 .. 73415 = 2100-12-31).
  // Only reached for a cell in the date column, so a bare 5-digit
  // number here is a date, not an amount.
  if (/^\d{5}$/.test(s)) {
    const serial = +s;
    if (serial >= 36526 && serial <= 73415) {
      const d = new Date(Math.round((serial - 25569) * 86400 * 1000));
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return null;
}

function isValidDate(d: Date, y: number, mo: number, da: number): boolean {
  return (
    !Number.isNaN(d.getTime()) &&
    d.getFullYear() === y &&
    d.getMonth() === mo &&
    d.getDate() === da
  );
}

/** Extract an hour (0–23) from a cell like "14:32" or "2026-01-05 02:15:00". */
export function parseHourCell(raw: string): number | null {
  const m = raw.match(/(?:^|[ T])(\d{1,2}):(\d{2})(?::\d{2})?\s*([APap][Mm])?/);
  if (!m) return null;
  let h = +m[1];
  if (m[3]) {
    const pm = m[3].toLowerCase() === "pm";
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
  }
  if (h < 0 || h > 23) return null;
  return h;
}

/** Parse an amount cell: strips ₦/$/€/£, commas, spaces; (1,000) = −1000. */
export function parseAmountCell(raw: string): number | null {
  let s = raw.trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s
    .replace(/[₦$€£]/g, "")
    .replace(/,/g, "")
    .replace(/\s+/g, "")
    .replace(/^(CR|DR)/i, "")
    .replace(/(CR|DR)$/i, "");
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = parseFloat(s);
  if (Number.isNaN(n)) return null;
  return negative ? -n : n;
}

/** Score how date-like a column's cells are (0–1). */
function dateLikeness(rows: string[][], col: number): number {
  let hits = 0;
  let total = 0;
  for (const r of rows.slice(0, 40)) {
    const cell = (r[col] ?? "").trim();
    if (!cell) continue;
    total++;
    if (parseDateCell(cell)) hits++;
  }
  return total === 0 ? 0 : hits / total;
}

/**
 * Score how amount-like a column's cells are (0–1). A debit/credit column
 * is sparse by nature — each row has either a debit OR a credit, and many
 * exports write "--" for the empty side — so empty and "--" cells are
 * ignored, not counted against the column. (Scoring them as misses is
 * what once made a balance column outscore a sparse credit column and get
 * read as income.)
 */
function amountLikeness(rows: string[][], col: number): number {
  let hits = 0;
  let total = 0;
  for (const r of rows.slice(0, 40)) {
    const cell = (r[col] ?? "").trim();
    if (!cell || cell === "--" || cell === "-") continue;
    total++;
    if (parseAmountCell(cell) !== null) hits++;
  }
  return total === 0 ? 0 : hits / total;
}

const HEADER_HINTS: { key: keyof ColumnMap; patterns: RegExp[] }[] = [
  {
    key: "date",
    patterns: [/^date$/i, /transaction\.?\s*date/i, /value\.?\s*date/i, /txn\.?\s*date/i, /posting\.?\s*date/i, /trans\.?\s*date/i, /trans\.?\s*time/i, /transaction.?time/i],
  },
  {
    key: "narration",
    patterns: [/narration/i, /description/i, /details/i, /particulars/i, /remarks/i, /transaction.?details/i, /memo/i],
  },
  {
    // Type comes before debit/credit: a "DR/CR" header must land here,
    // not be claimed as the debit column by the /\bdr\b/ hint below.
    key: "type",
    patterns: [/^type$/i, /direction/i, /\bdr\s*\/\s*cr\b/i, /\bcr\s*\/\s*dr\b/i, /debit.?credit/i, /transaction.?type/i, /^drcr$/i, /^crdr$/i],
  },
  {
    key: "debit",
    patterns: [/^debit/i, /withdrawal/i, /money.?out/i, /\bdr\b/i, /debit.?amount/i],
  },
  {
    key: "credit",
    patterns: [/^credit/i, /deposit/i, /money.?in/i, /\bcr\b/i, /credit.?amount/i],
  },
  {
    key: "balance",
    patterns: [/balance/i, /running.?balance/i],
  },
  {
    key: "amount",
    patterns: [/^amount$/i, /transaction.?amount/i, /value$/i],
  },
];

/** True when a cell reads as a direction word (Credit/Debit, CR/DR). */
export function parseTypeCell(raw: string): "in" | "out" | null {
  const s = raw.trim().toLowerCase();
  if (s === "credit" || s === "cr" || s === "c" || s === "in") return "in";
  if (s === "debit" || s === "dr" || s === "d" || s === "out") return "out";
  return null;
}

/**
 * True when a row reads as a header: at least two of its cells match
 * distinct header hints (date, narration, debit, credit, balance,
 * amount, type) and no cell parses as an amount. Data rows always carry
 * amounts; header rows never do. Two hints, not one: a title-block row
 * like "Date Printed | 03 Dec 2026" matches a date hint but is not a
 * header, and a summary row like "Opening Balance | ₦0.00" carries
 * amounts, so neither is mistaken for one.
 */
function rowLooksLikeHeader(row: string[]): boolean {
  const keys = new Set<string>();
  for (const cell of row) {
    const h = (cell ?? "").trim();
    if (!h) continue;
    for (const hint of HEADER_HINTS) {
      if (hint.patterns.some((p) => p.test(h))) keys.add(hint.key);
    }
  }
  if (keys.size < 2) return false;
  return row.filter((c) => parseAmountCell(c) !== null).length === 0;
}

function detectMap(rows: string[][]): {
  map: ColumnMap | null;
  /** Index of the header row, or -1 when no header row was found. */
  headerRow: number;
  notes: string[];
} {
  const notes: string[] = [];
  if (rows.length === 0) return { map: null, headerRow: -1, notes };

  // The header row is not always row 0: exports with a title block put
  // it further down (OPay puts it on row 7). Search the first ~10 rows
  // for the first header-looking row; everything above it is preamble
  // (title block, account details) and is skipped, not counted as data.
  let headerRow = -1;
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    if (rowLooksLikeHeader(rows[i])) {
      headerRow = i;
      break;
    }
  }
  const looksLikeHeader = headerRow >= 0;
  const header = looksLikeHeader ? rows[headerRow] : null;

  const dataRows = looksLikeHeader ? rows.slice(headerRow + 1) : rows;
  const colCount = Math.max(...rows.map((r) => r.length));
  const map: ColumnMap = { date: -1, narration: -1, debit: -1, credit: -1, balance: -1, amount: -1, type: -1 };
  const taken = new Set<number>();

  if (looksLikeHeader && header) {
    for (let c = 0; c < colCount; c++) {
      const h = (header[c] ?? "").trim();
      for (const hint of HEADER_HINTS) {
        // One column, one job: a "DR/CR" header is the type column,
        // never also the debit column.
        if (!taken.has(c) && map[hint.key] === -1 && hint.patterns.some((p) => p.test(h))) {
          map[hint.key] = c;
          taken.add(c);
        }
      }
    }
    notes.push(
      headerRow === 0
        ? "Columns read from your file's header row."
        : `Columns read from the header row (row ${headerRow + 1}) — the rows above it are the file's title block.`,
    );
  }

  // A column whose header says Balance is a running balance, never a
  // debit or credit column — no matter how amount-like its cells are.
  // (This is the guard that stops a balance column being read as income.)
  const balanceCols = new Set<number>();
  if (map.balance !== -1) balanceCols.add(map.balance);

  // Content-based fallback for a Type/Direction column (Credit/Debit, CR/DR).
  if (map.type === -1) {
    let best = -1;
    let bestScore = 0;
    for (let c = 0; c < colCount; c++) {
      if (taken.has(c) || c === map.date) continue;
      let hits = 0;
      let total = 0;
      for (const r of dataRows.slice(0, 40)) {
        const cell = (r[c] ?? "").trim();
        if (!cell) continue;
        total++;
        if (parseTypeCell(cell)) hits++;
      }
      const score = total === 0 ? 0 : hits / total;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (bestScore >= 0.5) {
      map.type = best;
      taken.add(best);
    }
  }

  // Content-based fallback / confirmation for the date column.
  if (map.date === -1) {
    let best = -1;
    let bestScore = 0;
    for (let c = 0; c < colCount; c++) {
      const s = dateLikeness(dataRows, c);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    if (bestScore >= 0.5) {
      map.date = best;
      if (!looksLikeHeader) notes.push("No header row found — columns were guessed from the data itself.");
    }
  }

  // Content-based fallback for amount columns. Balance columns are never
  // candidates for debit / credit / amount.
  const amountCols: { col: number; score: number }[] = [];
  for (let c = 0; c < colCount; c++) {
    if (c === map.date || c === map.type || balanceCols.has(c)) continue;
    const s = amountLikeness(dataRows, c);
    if (s >= 0.5) amountCols.push({ col: c, score: s });
  }
  amountCols.sort((a, b) => b.score - a.score);

  if (map.debit === -1 && map.credit === -1 && map.amount === -1) {
    if (amountCols.length >= 2) {
      // Debit usually sits left of credit in Nigerian exports; balance is
      // usually the last amount column. Take the two leftmost as debit/credit
      // and the rightmost as balance when there are 3+.
      const sorted = [...amountCols].sort((a, b) => a.col - b.col);
      map.debit = sorted[0].col;
      map.credit = sorted[1].col;
      if (sorted.length >= 3 && map.balance === -1) map.balance = sorted[sorted.length - 1].col;
      notes.push("Debit / credit columns were guessed from the numbers — check them below.");
    } else if (amountCols.length === 1) {
      map.amount = amountCols[0].col;
      notes.push(
        map.type !== -1
          ? "One amount column found — the Type column says which rows are money in vs out."
          : "One amount column found — its sign decides in vs out.",
      );
    }
  } else if (map.balance === -1 && amountCols.length >= 3) {
    const sorted = [...amountCols].sort((a, b) => a.col - b.col);
    map.balance = sorted[sorted.length - 1].col;
  }

  // Narration: the most text-heavy non-date, non-amount column.
  if (map.narration === -1) {
    let best = -1;
    let bestLen = 0;
    for (let c = 0; c < colCount; c++) {
      if (c === map.date || c === map.debit || c === map.credit || c === map.balance || c === map.amount || c === map.type) continue;
      let len = 0;
      let n = 0;
      for (const r of dataRows.slice(0, 40)) {
        const cell = (r[c] ?? "").trim();
        if (cell && parseAmountCell(cell) === null && !parseDateCell(cell)) {
          len += cell.length;
          n++;
        }
      }
      const avg = n === 0 ? 0 : len / n;
      if (avg > bestLen) {
        bestLen = avg;
        best = c;
      }
    }
    if (best !== -1 && bestLen >= 4) map.narration = best;
  }

  if (map.date === -1 || (map.debit === -1 && map.credit === -1 && map.amount === -1)) {
    // Could not tell what the columns are: say so and let the caller
    // offer the manual column map, instead of guessing wrong. A wrong
    // silent guess (a balance column read as income) is worse than asking.
    return { map: null, headerRow, notes };
  }
  return { map, headerRow, notes };
}

export interface ParseOptions {
  /** Explicit column map (from the manual step). Skips auto-detect. */
  manualMap?: ColumnMap;
  /** When true, the first row is a header even if it doesn't look like one. */
  hasHeader?: boolean;
}

/** Parse statement CSV text into rows. Never throws on bad input — a
 *  file with no usable rows returns an empty rows array plus notes. */
export function parseStatementCsv(text: string, opts: ParseOptions = {}): ParseResult {
  return parseStatementRows(splitCsv(text), opts);
}

/** Parse already-split statement rows (CSV text, an Excel sheet, a PDF
 *  table) into rows. Same engine, same rules, whatever the source. */
export function parseStatementRows(allRows: string[][], opts: ParseOptions = {}): ParseResult {
  const notes: string[] = [];
  if (allRows.length === 0) {
    return { rows: [], map: null, autoDetected: false, notes: ["That file looks empty."], skipped: 0 };
  }

  // The title block above the header row may name the account holder and
  // the account number — read it once, whatever the source.
  const preamble = extractPreamble(allRows);

  let map: ColumnMap | null = null;
  let autoDetected = true;
  let headerRow = -1;

  if (opts.manualMap) {
    map = opts.manualMap;
    autoDetected = false;
    if (opts.hasHeader) {
      // The header row may sit below a title block; find it, else row 0.
      headerRow = -1;
      for (let i = 0; i < Math.min(10, allRows.length); i++) {
        if (rowLooksLikeHeader(allRows[i])) {
          headerRow = i;
          break;
        }
      }
      if (headerRow === -1) headerRow = 0;
    }
  } else {
    const detected = detectMap(allRows);
    map = detected.map;
    headerRow = detected.headerRow;
    notes.push(...detected.notes);
  }

  if (!map) {
    return {
      rows: [],
      map: null,
      autoDetected,
      notes: [
        ...notes,
        "We couldn't work out which column is which. Pick the columns yourself below — it takes ten seconds.",
      ],
      skipped: 0,
      preamble,
      headerRow,
    };
  }

  // Rows above the header row are preamble (title block), not data —
  // they are skipped, not counted as skipped data rows.
  const dataRows = headerRow >= 0 ? allRows.slice(headerRow + 1) : allRows;
  const rows: ParsedRow[] = [];
  let skipped = 0;

  for (const r of dataRows) {
    const dateCell = (r[map.date] ?? "").trim();
    const date = parseDateCell(dateCell);
    if (!date) {
      skipped++;
      continue;
    }
    let amount: number | null = null;
    if (map.amount !== -1) {
      amount = parseAmountCell(r[map.amount] ?? "");
      // A Type/Direction column decides the sign of a single Amount column:
      // "Debit"/"DR" rows are money out even when the amount is unsigned.
      if (amount !== null && map.type !== -1) {
        const dir = parseTypeCell(r[map.type] ?? "");
        if (dir === "in") amount = Math.abs(amount);
        else if (dir === "out") amount = -Math.abs(amount);
      }
    } else {
      const d = map.debit !== -1 ? parseAmountCell(r[map.debit] ?? "") : null;
      const c = map.credit !== -1 ? parseAmountCell(r[map.credit] ?? "") : null;
      const debit = d !== null && d !== 0 ? Math.abs(d) : 0;
      const credit = c !== null && c !== 0 ? Math.abs(c) : 0;
      if (debit === 0 && credit === 0) {
        // Some exports put a signed value in the debit column only.
        amount = d;
      } else {
        amount = credit - debit;
      }
    }
    if (amount === null || amount === 0 || Number.isNaN(amount)) {
      skipped++;
      continue;
    }
    const narration =
      map.narration !== -1 ? (r[map.narration] ?? "").trim() : "";
    const hour =
      parseHourCell(dateCell) ?? (map.narration !== -1 ? parseHourCell(r[map.narration] ?? "") : null);
    rows.push({ date, narration, amount, hour, raw: r });
  }

  rows.sort((a, b) => a.date.getTime() - b.date.getTime());
  if (skipped > 0) {
    notes.push(`${skipped} row${skipped === 1 ? "" : "s"} skipped (no readable date or amount).`);
  }
  return { rows, map, autoDetected, notes, skipped, preamble, headerRow };
}

/** Header labels for the manual column-map step, from split rows.
 *  Uses the detected header row (which may sit below a title block),
 *  not just the first row. */
export function headersFromRows(rows: string[][]): string[] {
  if (rows.length === 0) return [];
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    if (rowLooksLikeHeader(rows[i])) return rows[i].map((c) => c.trim());
  }
  return rows[0].map((_, i) => `Column ${i + 1}`);
}

/** Header labels for the manual column-map step. */
export function csvHeaders(text: string): string[] {
  return headersFromRows(splitCsv(text));
}
