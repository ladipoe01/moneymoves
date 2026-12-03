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

function dateToDdMmYyyy(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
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
  const wb = XLSX.read(data, { type: "array", cellDates: true });
  let best: string[][] = [];
  let bestCount = 0;
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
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
    const nonEmpty = rows.filter((r) => r.some((c) => c !== "")).length;
    if (nonEmpty > bestCount) {
      bestCount = nonEmpty;
      best = rows;
    }
  }
  return best.filter((r) => r.some((c) => c !== ""));
}
