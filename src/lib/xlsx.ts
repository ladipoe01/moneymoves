/**
 * Excel statement parsing — runs ENTIRELY in the browser.
 *
 * The file is read with FileReader and parsed here in the page with
 * SheetJS. Nothing is fetched, posted or uploaded anywhere: there is no
 * /api endpoint that receives statement data, and this module makes no
 * network calls at all.
 *
 * OPay exports its statement as .xlsx, so this is the format most
 * Nigerian users will actually have. Both .xlsx and legacy .xls open
 * through the same SheetJS read path.
 */
import * as XLSX from "xlsx";
import { extractPreamble, type Preamble } from "./internal";

function dateToDdMmYyyy(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

/**
 * The stored sheet dimension (`ws["!ref"]`) is NOT trusted: some exports
 * declare a range that starts below the real first rows (an OPay export
 * declares A10:H8388 while the header sits on row 7 and data starts on
 * row 8), and SheetJS silently drops every row outside it. The true
 * extent is computed from the actual cells and the range is reset before
 * converting, so all rows come through.
 */
function sheetTrueExtent(ws: XLSX.WorkSheet): string | null {
  let minR = Infinity;
  let maxR = -1;
  let minC = Infinity;
  let maxC = -1;
  for (const key of Object.keys(ws)) {
    if (key[0] === "!") continue;
    const cell = XLSX.utils.decode_cell(key);
    if (cell.r < minR) minR = cell.r;
    if (cell.r > maxR) maxR = cell.r;
    if (cell.c < minC) minC = cell.c;
    if (cell.c > maxC) maxC = cell.c;
  }
  if (maxR < 0) return null;
  return XLSX.utils.encode_range({ s: { r: minR, c: minC }, e: { r: maxR, c: maxC } });
}

function sheetToRows(ws: XLSX.WorkSheet): string[][] {
  const extent = sheetTrueExtent(ws);
  if (extent) ws["!ref"] = extent;
  const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
    raw: true,
    blankrows: false,
  }) as unknown[][];
  const rows: string[][] = raw.map((r) =>
    (Array.isArray(r) ? r : []).map((cell) => {
      if (cell === null || cell === undefined) return "";
      if (cell instanceof Date) return dateToDdMmYyyy(cell);
      if (typeof cell === "number") return String(cell);
      if (typeof cell === "boolean") return cell ? "TRUE" : "FALSE";
      return String(cell).trim();
    }),
  );
  return rows.filter((r) => r.some((c) => c !== ""));
}

/** One sheet of a workbook, as raw rows. */
export interface SheetRows {
  name: string;
  rows: string[][];
  /** Holder name / account number from the sheet's title block, if any. */
  preamble: Preamble;
}

/**
 * Read every sheet of a workbook (ArrayBuffer from FileReader) as rows.
 * Never throws on a bad file — an unreadable workbook comes back empty.
 */
export function workbookToSheets(data: ArrayBuffer): SheetRows[] {
  try {
    const wb = XLSX.read(data, { type: "array", cellDates: true });
    return wb.SheetNames.map((name) => {
      const ws = wb.Sheets[name];
      if (!ws) return { name, rows: [] as string[][], preamble: {} as Preamble };
      const rows = sheetToRows(ws);
      return { name, rows, preamble: extractPreamble(rows) };
    }).filter((s) => s.rows.length > 0);
  } catch {
    return [];
  }
}

/**
 * Read a workbook (ArrayBuffer from FileReader) and return its rows as
 * plain strings, ready for the shared statement parser. The sheet with
 * the most non-empty rows wins; a workbook's cover or summary sheet
 * loses to the real transaction sheet. Date cells come back as real
 * Dates (cellDates) and are written out as dd/mm/yyyy text; a date
 * stored as a bare Excel serial is handled by the date parser instead.
 */
export function workbookToRows(data: ArrayBuffer): string[][] {
  const sheets = workbookToSheets(data);
  if (sheets.length === 0) return [];
  let best = sheets[0];
  for (const s of sheets) if (s.rows.length > best.rows.length) best = s;
  return best.rows;
}
