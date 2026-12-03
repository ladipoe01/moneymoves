/**
 * Format checks: the new upload formats and parser fixes.
 *
 * - dd-Mon-yyyy dates (05-Jan-2026)
 * - Type/Direction column (Credit/Debit, CR/DR) flipping a single Amount
 * - signed amounts still work; Type wins over a wrong sign
 * - Excel serial dates
 * - .xlsx and legacy .xls workbooks (real dates, text dates + Type)
 * - PDF statements (PalmPay / OPay / generic layouts) parsed exactly,
 *   with the balance integrity check refusing a corrupt one
 *
 * Run: npx tsx tests/format-check.mjs   (via `npm test`)
 * Exit 0 = all checks pass.
 */
import * as XLSX from "xlsx";
import { parseDateCell, parseStatementCsv, parseStatementRows } from "../src/lib/csv.ts";
import { workbookToRows } from "../src/lib/xlsx.ts";
import { parseStatementPdf } from "../src/lib/pdf.ts";
import {
  PDF_FIXTURES,
  buildAmountTypeMultipagePdf,
  buildBlankPdf,
  buildBrokenDriftPdf,
  buildBrokenSignPdf,
  buildCorruptPdf,
  buildWrappedSwapPdf,
} from "./pdf-fixtures.mjs";

let failures = 0;
function check(name, actual, expected) {
  const ok = Object.is(actual, expected);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: got ${actual}, expected ${expected}`);
  if (!ok) failures++;
}

function totals(rows) {
  const totalIn = Math.round(rows.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0));
  const totalOut = Math.round(-rows.filter((r) => r.amount < 0).reduce((s, r) => s + r.amount, 0));
  return { totalIn, totalOut };
}

// --- dd-Mon-yyyy dates ---
check("05-Jan-2026 parses", parseDateCell("05-Jan-2026")?.toDateString(), "Mon Jan 05 2026");
check("05/Jan/2026 parses", parseDateCell("05/Jan/2026")?.toDateString(), "Mon Jan 05 2026");
check("05-Jan-26 parses", parseDateCell("05-Jan-26")?.toDateString(), "Mon Jan 05 2026");
check("12 Jan 2026 still parses", parseDateCell("12 Jan 2026")?.toDateString(), "Mon Jan 12 2026");
check("05/01/2026 still parses", parseDateCell("05/01/2026")?.toDateString(), "Mon Jan 05 2026");
check("Excel serial 46027 parses", parseDateCell("46027")?.toDateString(), "Mon Jan 05 2026");

// --- Delimiter detection: comma, semicolon and tab exports --- 
const semicolon = parseStatementCsv(
  "Date;Description;Debit;Credit\\n05-Jan-2026;Salary;--;850000\\n06-Jan-2026;SHOPRITE;42500;--",
);
check("semicolon CSV rows", semicolon.rows.length, 2);
check("semicolon CSV income", totals(semicolon.rows).totalIn, 850000);
check("semicolon CSV spending", totals(semicolon.rows).totalOut, 42500);

const tabbed = parseStatementCsv(
  "Date\\tDescription\\tDebit\\tCredit\\n05-Jan-2026\\tSalary\\t--\\t850000\\n06-Jan-2026\\tSHOPRITE\\t42500\\t--",
);
check("tab CSV rows", tabbed.rows.length, 2);
check("tab CSV income", totals(tabbed.rows).totalIn, 850000);
check("tab CSV spending", totals(tabbed.rows).totalOut, 42500);

// --- Type column: Credit/Debit words, unsigned amounts ---
const t1 = parseStatementCsv(
  "Date,Description,Type,Amount\n05-Jan-2026,Salary,Credit,850000\n06-Jan-2026,SHOPRITE,Debit,42500\n07-Jan-2026,DSTV,Debit,15700\n",
);
check("type words rows", t1.rows.length, 3);
check("type words in", totals(t1.rows).totalIn, 850000);
check("type words out", totals(t1.rows).totalOut, 58200);

// --- Type column: CR/DR header ---
const t2 = parseStatementCsv(
  "Date,Narration,DR/CR,Amount\n05-Jan-2026,Salary,CR,850000\n06-Jan-2026,SHOPRITE,DR,42500\n",
);
check("CR/DR rows", t2.rows.length, 2);
check("CR/DR in", totals(t2.rows).totalIn, 850000);
check("CR/DR out", totals(t2.rows).totalOut, 42500);
check("CR/DR type mapped", t2.map?.type, 2);

// --- Signed amounts still work; Type wins over a wrong sign ---
const t3 = parseStatementCsv(
  "Date,Description,Amount\n05-Jan-2026,Salary,850000\n06-Jan-2026,SHOPRITE,-42500\n",
);
check("signed rows", t3.rows.length, 2);
check("signed out", totals(t3.rows).totalOut, 42500);
const t4 = parseStatementCsv(
  "Date,Description,Type,Amount\n05-Jan-2026,Salary,Credit,-850000\n06-Jan-2026,SHOPRITE,Debit,42500\n",
);
check("type beats sign", totals(t4.rows).totalIn, 850000);
check("type beats sign out", totals(t4.rows).totalOut, 42500);

// --- Classic debit/credit untouched ---
const t5 = parseStatementCsv(
  "Date,Description,Debit,Credit\n05/01/2026,Salary,,850000\n06/01/2026,SHOPRITE,42500,\n",
);
check("classic rows", t5.rows.length, 2);
check("classic out", totals(t5.rows).totalOut, 42500);

// --- .xlsx: real Excel dates + debit/credit, summary sheet ignored ---
const wb1 = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  wb1,
  XLSX.utils.aoa_to_sheet([
    ["Date", "Description", "Debit", "Credit", "Balance"],
    [new Date(2026, 0, 5), "Transfer from Adaeze Okafor", null, 850000, 850000],
    [new Date(2026, 0, 6), "SHOPRITE LEKKI", 42500, null, 807500],
    [new Date(2026, 0, 7), "DSTV Subscription", 15700, null, 791800],
    [new Date(2026, 0, 8), "Transfer to James Olaks", 120000, null, 671800],
  ]),
  "Statement",
);
XLSX.utils.book_append_sheet(wb1, XLSX.utils.aoa_to_sheet([["Summary"], ["Total in", 850000]]), "Summary");
const x1 = parseStatementRows(workbookToRows(XLSX.write(wb1, { bookType: "xlsx", type: "array" })));
check("xlsx rows", x1.rows.length, 4);
check("xlsx in", totals(x1.rows).totalIn, 850000);
check("xlsx out", totals(x1.rows).totalOut, 178200);

// --- .xlsx: text dates + Type column ---
const wb2 = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  wb2,
  XLSX.utils.aoa_to_sheet([
    ["Date", "Narration", "Type", "Amount"],
    ["05-Jan-2026", "Salary", "Credit", "850,000.00"],
    ["06-Jan-2026", "SHOPRITE", "Debit", "42,500.00"],
  ]),
  "Sheet1",
);
const x2 = parseStatementRows(workbookToRows(XLSX.write(wb2, { bookType: "xlsx", type: "array" })));
check("xlsx type rows", x2.rows.length, 2);
check("xlsx type out", totals(x2.rows).totalOut, 42500);

// --- legacy .xls, same book ---
const x3 = parseStatementRows(workbookToRows(XLSX.write(wb1, { bookType: "xls", type: "array" })));
check("xls rows", x3.rows.length, 4);
check("xls out", totals(x3.rows).totalOut, 178200);

// --- PDF statements ---
for (const [name, fx] of Object.entries(PDF_FIXTURES)) {
  const bytes = await fx.build();
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const res = await parseStatementPdf(ab);
  check(`${name} rows`, res.rows.length, fx.rows);
  check(`${name} in`, totals(res.rows).totalIn, fx.totalIn);
  check(`${name} out`, totals(res.rows).totalOut, fx.totalOut);
}

// --- PDF integrity: corrupt balance is refused, never guessed ---
const corrupt = await buildCorruptPdf();
const bad = await parseStatementPdf(
  corrupt.buffer.slice(corrupt.byteOffset, corrupt.byteOffset + corrupt.byteLength),
);
check("corrupt pdf refused", bad.rows.length, 0);
check("corrupt pdf flagged", bad.refused, true);
check("corrupt pdf guides", bad.notes[0].includes("CSV or Excel"), true);

// --- PDF integrity: swapped debit/credit is refused (step rate ~0) ---
const brokenSign = await buildBrokenSignPdf();
const badSign = await parseStatementPdf(
  brokenSign.buffer.slice(brokenSign.byteOffset, brokenSign.byteOffset + brokenSign.byteLength),
);
check("broken-sign pdf refused", badSign.rows.length, 0);
check("broken-sign pdf flagged", badSign.refused, true);

// --- PDF integrity: one far-off balance is refused by the drift backstop ---
// (its step rate is 0.6, so only the cumulative drift catches it)
const brokenDrift = await buildBrokenDriftPdf();
const badDrift = await parseStatementPdf(
  brokenDrift.buffer.slice(brokenDrift.byteOffset, brokenDrift.byteOffset + brokenDrift.byteLength),
);
check("broken-drift pdf refused", badDrift.rows.length, 0);
check("broken-drift pdf flagged", badDrift.refused, true);

// --- Two-section OPay-shaped PDF: names, both sections, clean narrations ---
const wrapped = await buildWrappedSwapPdf();
const wres = await parseStatementPdf(
  wrapped.buffer.slice(wrapped.byteOffset, wrapped.byteOffset + wrapped.byteLength),
);
check("wrapped-swap not refused", wres.refused, undefined);
check("wrapped-swap sections", (wres.sections ?? []).length, 2);
check("wrapped-swap wallet name", wres.sections?.[0]?.name, "Wallet Account");
check("wrapped-swap savings name", wres.sections?.[1]?.name, "Savings Account");
check("wrapped-swap savings rows", wres.sections?.[1]?.result.rows.length, 3);
check("wrapped-swap savings in", totals(wres.sections?.[1]?.result.rows ?? []).totalIn, 20100);
check("wrapped-swap savings out", totals(wres.sections?.[1]?.result.rows ?? []).totalOut, 5000);
const wLast = wres.rows[wres.rows.length - 1];
check("wrapped-swap last wallet narration clean", (wLast?.narration ?? "").includes("Period:"), false);
const wFirst = wres.rows[0];
check("wrapped-swap wrapped head kept", (wFirst?.narration ?? "").includes("Transfer from Adaeze O."), true);
check("wrapped-swap wrapped tail kept", (wFirst?.narration ?? "").includes("Adaeze Trf for Customer"), true);

// --- Multi-page Type/Amount PDF: the straddled row's narration reassembles ---
const multiBytes = await buildAmountTypeMultipagePdf();
const multi = await parseStatementPdf(
  multiBytes.buffer.slice(multiBytes.byteOffset, multiBytes.byteOffset + multiBytes.byteLength),
);
check("multipage not refused", multi.refused, undefined);
check("multipage rows", multi.rows.length, 5);
check("multipage straddle head kept", (multi.rows[2]?.narration ?? "").includes("Longname Person"), true);
check("multipage straddle tail kept", (multi.rows[2]?.narration ?? "").includes("901****111"), true);

// --- PDF with no text layer is refused with guidance ---
const blank = await buildBlankPdf();
const blankRes = await parseStatementPdf(
  blank.buffer.slice(blank.byteOffset, blank.byteOffset + blank.byteLength),
);
check("blank pdf refused", blankRes.rows.length, 0);
check("blank pdf guides", blankRes.notes[0].includes("CSV or Excel"), true);

// --- Not a PDF at all ---
const garbage = await parseStatementPdf(new TextEncoder().encode("not a pdf at all").buffer);
check("garbage refused", garbage.rows.length, 0);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
