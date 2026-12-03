// Realistic statement-PDF fixtures for the format tests and browser checks.
// Built with pdf-lib (devDependency). All data is fictional.
// Run directly (`node tests/pdf-fixtures.mjs`) to write them to /tmp/pdf-probe/.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as fs from "node:fs";

async function makePdf(draw) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  draw(page, font, bold);
  return doc.save();
}

/** Multi-page PDF: one draw callback per page, each getting a fresh page. */
async function makePdfPages(draws) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const draw of draws) {
    const page = doc.addPage([595, 842]);
    draw(page, font, bold);
  }
  return doc.save();
}

/** Draw one table row's cells at a y (no header, no stepping). */
function row(page, font, y, cols, cells, size = 10) {
  cells.forEach((c, i) => c && page.drawText(c, { x: cols[i], y, size, font }));
}

function table(page, font, bold, y0, cols, header, rows) {
  let y = y0;
  header.forEach((h, i) => page.drawText(h, { x: cols[i], y, size: 10, font: bold }));
  y -= 18;
  for (const r of rows) {
    r.forEach((c, i) => c && page.drawText(c, { x: cols[i], y, size: 10, font }));
    y -= 16;
  }
  return y;
}

export async function buildPalmpayPdf() {
  return makePdf((page, font, bold) => {
    let y = 782;
    page.drawText("PalmPay Account Statement", { x: 50, y, size: 16, font: bold });
    y -= 20;
    page.drawText("Account: 8034567890   Period: 01-Jan-2026 to 31-Jan-2026", { x: 50, y, size: 10, font });
    y = table(page, font, bold, y - 30, [50, 130, 370, 450, 520],
      ["Date", "Description", "Debit", "Credit", "Balance"],
      [
        ["05-Jan-2026", "Transfer from Adaeze Okafor", "", "850,000.00", "850,000.00"],
        ["06-Jan-2026", "SHOPRITE LEKKI", "42,500.00", "", "807,500.00"],
        ["07-Jan-2026", "DSTV Subscription", "15,700.00", "", "791,800.00"],
        ["08-Jan-2026", "Transfer to James Olaks", "120,000.00", "", "671,800.00"],
        ["09-Jan-2026", "Salary - Fixstant Universal", "", "250,000.00", "921,800.00"],
        ["10-Jan-2026", "Bolt Ride", "3,200.00", "", "918,600.00"],
        ["11-Jan-2026", "JUMIA ORDER", "142,000.00", "", "776,600.00"],
        ["12-Jan-2026", "Airtime Top-up MTN", "5,000.00", "", "771,600.00"],
      ]);
    page.drawText("Page 1 of 1", { x: 50, y: y - 20, size: 9, font, color: rgb(0.5, 0.5, 0.5) });
  });
}

export async function buildOpayPdf() {
  return makePdf((page, font, bold) => {
    let y = 782;
    page.drawText("OPay Account Statement", { x: 50, y, size: 16, font: bold });
    y -= 20;
    page.drawText("Name: ENOCH OLAKANMI   Account: 9026804170", { x: 50, y, size: 10, font });
    y = table(page, font, bold, y - 30, [50, 140, 400, 490],
      ["Date", "Description", "Amount", "Balance"],
      [
        ["05-Jan-2026", "Transfer from Adaeze Okafor", "+850,000.00", "850,000.00"],
        ["06-Jan-2026", "Payment to SHOPRITE LEKKI STORE", "-42,500.00", "807,500.00"],
        ["07-Jan-2026", "DSTV Subscription Payment via", "-15,700.00", "791,800.00"],
        ["", "Quickteller - DSTV Compact", "", ""],
        ["08-Jan-2026", "Transfer to James Olaks", "-120,000.00", "671,800.00"],
        ["09-Jan-2026", "Salary Credit - Fixstant", "+250,000.00", "921,800.00"],
        ["10-Jan-2026", "Bolt Trip - Lekki to Yaba", "-3,200.00", "918,600.00"],
      ]);
    page.drawText("Generated on 01-Feb-2026", { x: 50, y: y - 20, size: 9, font, color: rgb(0.5, 0.5, 0.5) });
  });
}

export async function buildGenericPdf() {
  return makePdf((page, font, bold) => {
    let y = 782;
    page.drawText("GTBank Statement of Account", { x: 50, y, size: 16, font: bold });
    y -= 20;
    page.drawText("Account Number: 0123456789   Currency: NGN", { x: 50, y, size: 10, font });
    y = table(page, font, bold, y - 30, [50, 120, 340, 420, 490],
      ["Date", "Narration", "Type", "Amount", "Balance"],
      [
        ["05/01/2026", "Salary", "Credit", "850,000.00", "850,000.00"],
        ["06/01/2026", "SHOPRITE", "Debit", "42,500.00", "807,500.00"],
        ["07/01/2026", "DSTV", "Debit", "15,700.00", "791,800.00"],
        ["08/01/2026", "Transfer to James Olaks", "Debit", "120,000.00", "671,800.00"],
      ]);
    page.drawText("Please report any discrepancy within 30 days.", { x: 50, y: y - 20, size: 9, font, color: rgb(0.5, 0.5, 0.5) });
  });
}

export async function buildCorruptPdf() {
  return makePdf((page, font, bold) => {
    let y = 782;
    page.drawText("PalmPay Account Statement", { x: 50, y, size: 16, font: bold });
    table(page, font, bold, y - 50, [50, 130, 370, 450, 520],
      ["Date", "Description", "Debit", "Credit", "Balance"],
      [
        ["05-Jan-2026", "Transfer from Adaeze Okafor", "", "850,000.00", "850,000.00"],
        ["06-Jan-2026", "SHOPRITE LEKKI", "42,500.00", "", "999,999.00"],
        ["07-Jan-2026", "DSTV Subscription", "15,700.00", "", "791,800.00"],
        ["08-Jan-2026", "Transfer to James Olaks", "120,000.00", "", "671,800.00"],
      ]);
  });
}

export async function buildBlankPdf() {
  return makePdf((page, font, bold) => {
    page.drawText("PalmPay Account Statement", { x: 50, y: 780, size: 16, font: bold });
    page.drawText("This page is a scanned image with no text layer.", { x: 50, y: 750, size: 10, font });
  });
}

export const PDF_FIXTURES = {
  "palmpay.pdf": { build: buildPalmpayPdf, rows: 8, totalIn: 1100000, totalOut: 328400 },
  "opay.pdf": { build: buildOpayPdf, rows: 6, totalIn: 1100000, totalOut: 181400 },
  "generic.pdf": { build: buildGenericPdf, rows: 4, totalIn: 850000, totalOut: 178200 },
  // OPay-shaped: Trans. Time header (money labels 0.1pt low), wrapped
  // descriptions, two sections, and a debit listed before the funding
  // credit that pays for it (balance reflects the credit first).
  // Top level is the Wallet section; the Savings section is checked
  // separately in format-check.
  "wrapped-swap.pdf": { build: buildWrappedSwapPdf, rows: 6, totalIn: 65000, totalOut: 29000 },
  // Another bank's layout: dd/mm/yyyy, space thousand separators, $
  // amounts, summary block AFTER the table.
  "euro-dates.pdf": { build: buildEuroDatesPdf, rows: 4, totalIn: 850000, totalOut: 178200 },
  // Single Amount + Type (CR/DR) column, yyyy-mm-dd dates, two pages
  // with one row straddling the page break.
  "amount-type-multipage.pdf": { build: buildAmountTypeMultipagePdf, rows: 5, totalIn: 850000, totalOut: 181400 },
  // No header row at all: the positional fallback guesses the columns.
  "headerless.pdf": { build: buildHeaderlessPdf, rows: 4, totalIn: 850000, totalOut: 178200 },
};

/**
 * OPay-shaped statement with the two hard cases: a wrapped description
 * (head above its date line, tail below it) and an adjacent transposed
 * pair — the debit is listed before the funding credit, while the
 * balance column reflects the credit first. The old single-step
 * balance check refused this shape; the order-tolerant check must pass
 * it. Fictional people, amounts and references.
 *
 * Wallet (opening 1,000; true order r1, r2, r4, r3, r5, r6):
 *   r1 +50,000 (bal 51,000), r2 -20,000 (31,000),
 *   r3 -8,000 (bal 33,000, post-pair), r4 +10,000 (bal 41,000, mid-pair),
 *   r5 -1,000 (32,000), r6 +5,000 (37,000). In 65,000, out 29,000.
 * Savings: +20,000, +100, -5,000. In 20,100, out 5,000.
 */
export async function buildWrappedSwapPdf() {
  const cols = [35, 140, 210, 340, 400, 460, 515, 560];
  const header = ["Trans. Time", "Value Date", "Description", "Debit", "Credit", "Balance After", "Channel", "Transaction Reference"];
  return makePdfPages([
    (page, font, bold) => {
      let y = 782;
      page.drawText("OPay Account Statement", { x: 35, y, size: 16, font: bold });
      page.drawText("Name: ADAEZE OKAFOR   Account: 8012345678", { x: 35, y: y - 20, size: 10, font });
      // Title block: label and period share one line.
      page.drawText("Wallet Account", { x: 35, y: y - 42, size: 10, font: bold });
      page.drawText("Period: 03 Jan 2026 - 08 Jan 2026", { x: 330, y: y - 42, size: 10, font });
      page.drawText("Opening Balance   Total Debit   Debit Count", { x: 35, y: y - 62, size: 10, font });
      page.drawText("1,000.00   29,000.00   3", { x: 35, y: y - 74, size: 10, font });
      page.drawText("Closing Balance   Total Credit   Credit Count", { x: 35, y: y - 86, size: 10, font });
      page.drawText("37,000.00   65,000.00   3", { x: 35, y: y - 98, size: 10, font });
      // Header: money labels sit 0.1pt below the rest (fractional offset).
      const hy = y - 122;
      header.forEach((h, i) => {
        const money = i >= 3 && i <= 5;
        page.drawText(h, { x: cols[i], y: money ? hy - 0.1 : hy, size: 9, font: bold });
      });
      // r1, wrapped: head 5pt above its date line, tail 5pt below it.
      page.drawText("Transfer from Adaeze O.", { x: cols[2], y: hy - 23, size: 9, font });
      row(page, font, hy - 28, cols,
        ["05 Jan 2026 09:00:00", "05 Jan 2026", "801****111", "", "50,000.00", "51,000.00", "Mobile", "REF001"], 9);
      page.drawText("Adaeze Trf for Customer", { x: cols[2], y: hy - 33, size: 9, font });
      row(page, font, hy - 44, cols,
        ["05 Jan 2026 10:00:00", "05 Jan 2026", "Transfer to Chidi Eze", "20,000.00", "", "31,000.00", "Mobile", "REF002"], 9);
      row(page, font, hy - 60, cols,
        ["06 Jan 2026 11:00:00", "06 Jan 2026", "Transfer to Mama Nkechi", "8,000.00", "", "33,000.00", "Mobile", "REF003"], 9);
      row(page, font, hy - 76, cols,
        ["06 Jan 2026 12:00:00", "06 Jan 2026", "Transfer from Tunde B.", "", "10,000.00", "41,000.00", "Mobile", "REF004"], 9);
      row(page, font, hy - 92, cols,
        ["07 Jan 2026 09:00:00", "07 Jan 2026", "Airtime Top-up MTN", "1,000.00", "", "32,000.00", "Mobile", "REF005"], 9);
      row(page, font, hy - 108, cols,
        ["08 Jan 2026 10:00:00", "08 Jan 2026", "Transfer from Adaeze O.", "", "5,000.00", "37,000.00", "Mobile", "REF006"], 9);
      page.drawText("Page 1 of 2", { x: 35, y: 40, size: 9, font, color: rgb(0.5, 0.5, 0.5) });
    },
    (page, font, bold) => {
      let y = 800;
      page.drawText("Savings Account", { x: 35, y, size: 10, font: bold });
      page.drawText("Period: 01 Jan 2026 - 08 Jan 2026", { x: 330, y, size: 10, font });
      page.drawText("Opening Balance   Total Debit   Debit Count", { x: 35, y: y - 20, size: 10, font });
      page.drawText("0.00   5,000.00   1", { x: 35, y: y - 32, size: 10, font });
      page.drawText("Closing Balance   Total Credit   Credit Count", { x: 35, y: y - 44, size: 10, font });
      page.drawText("15,100.00   20,100.00   2", { x: 35, y: y - 56, size: 10, font });
      const hy = y - 80;
      header.forEach((h, i) => page.drawText(h, { x: cols[i], y: hy, size: 9, font: bold }));
      row(page, font, hy - 16, cols,
        ["17 Feb 2026 10:00:00", "17 Feb 2026", "OWealth Deposit", "", "20,000.00", "20,000.00", "Mobile", "REF101"], 9);
      row(page, font, hy - 32, cols,
        ["18 Feb 2026 10:00:00", "18 Feb 2026", "OWealth Interest Earned", "", "100.00", "20,100.00", "Mobile", "REF102"], 9);
      row(page, font, hy - 48, cols,
        ["19 Feb 2026 10:00:00", "19 Feb 2026", "Withdrawal and Payment", "5,000.00", "", "15,100.00", "Mobile", "REF103"], 9);
      page.drawText("Page 2 of 2", { x: 35, y: 40, size: 9, font, color: rgb(0.5, 0.5, 0.5) });
    },
  ]);
}

/** Another bank's layout: dd/mm/yyyy, space separators, $ amounts,
 *  summary block after the table instead of before it. */
export async function buildEuroDatesPdf() {
  return makePdf((page, font, bold) => {
    let y = 782;
    page.drawText("First Bank Statement of Account", { x: 50, y, size: 16, font: bold });
    y -= 20;
    page.drawText("Account Number: 0123456789   Currency: NGN", { x: 50, y, size: 10, font });
    y = table(page, font, bold, y - 30, [50, 120, 340, 420, 500],
      ["Date", "Narration", "Withdrawal", "Deposit", "Balance"],
      [
        ["05/01/2026", "Salary - Northwind Ltd", "", "$850 000.00", "850 000.00"],
        ["06/01/2026", "SHOPRITE LEKKI", "42 500.00", "", "807 500.00"],
        ["07/01/2026", "DSTV Subscription", "15 700.00", "", "791 800.00"],
        ["08/01/2026", "Transfer to James Olaks", "120 000.00", "", "671 800.00"],
      ]);
    page.drawText("Opening Balance: 0.00", { x: 50, y: y - 20, size: 10, font });
    page.drawText("Total Debit: 178,200.00   Total Credit: 850,000.00", { x: 50, y: y - 36, size: 10, font });
  });
}

/** Single Amount + Type (CR/DR) column, yyyy-mm-dd dates, two pages
 *  with one row straddling the page break: its description head sits
 *  at the bottom of page 1, its date line at the top of page 2. */
export async function buildAmountTypeMultipagePdf() {
  const cols = [50, 130, 340, 420, 490];
  const header = ["Date", "Description", "Type", "Amount", "Balance"];
  return makePdfPages([
    (page, font, bold) => {
      let y = 782;
      page.drawText("Zenith Bank Statement", { x: 50, y, size: 16, font: bold });
      page.drawText("Account: 0123456789", { x: 50, y: y - 20, size: 10, font });
      const hy = y - 62;
      header.forEach((h, i) => page.drawText(h, { x: cols[i], y: hy, size: 10, font: bold }));
      row(page, font, hy - 18, cols, ["2026-01-05", "Salary - Northwind Ltd", "CR", "$850,000.00", "850,000.00"]);
      row(page, font, hy - 34, cols, ["2026-01-06", "SHOPRITE LEKKI", "DR", "$42,500.00", "807,500.00"]);
      // Head of the straddled row, at the bottom of page 1.
      page.drawText("Transfer to Longname Person", { x: cols[1], y: 60, size: 10, font });
      page.drawText("Page 1 of 2", { x: 50, y: 40, size: 9, font, color: rgb(0.5, 0.5, 0.5) });
    },
    (page, font, bold) => {
      // Its date line, at the top of page 2, with the tail just below.
      row(page, font, 800, cols, ["2026-01-07", "OPay Transfer", "DR", "$15,700.00", "791,800.00"]);
      page.drawText("901****111", { x: cols[1], y: 795, size: 10, font });
      row(page, font, 779, cols, ["2026-01-08", "Transfer to James Olaks", "DR", "$120,000.00", "671,800.00"]);
      row(page, font, 763, cols, ["2026-01-09", "Bolt Ride", "DR", "$3,200.00", "668,600.00"]);
      page.drawText("Page 2 of 2", { x: 50, y: 40, size: 9, font, color: rgb(0.5, 0.5, 0.5) });
    },
  ]);
}

/** No header row at all: the positional fallback guesses the columns
 *  from the data itself. */
export async function buildHeaderlessPdf() {
  return makePdf((page, font, bold) => {
    page.drawText("Monthly Statement", { x: 50, y: 782, size: 16, font: bold });
    let y = 740;
    const cols = [50, 140, 340, 420, 500];
    for (const r of [
      ["05-Jan-2026", "Salary", "", "850,000.00", "850,000.00"],
      ["06-Jan-2026", "SHOPRITE", "42,500.00", "", "807,500.00"],
      ["07-Jan-2026", "DSTV", "15,700.00", "", "791,800.00"],
      ["08-Jan-2026", "Transfer to James", "120,000.00", "", "671,800.00"],
    ]) {
      row(page, font, y, cols, r);
      y -= 16;
    }
  });
}

/** Debit and credit columns swapped relative to the balance: the
 *  amounts are the negative of what the balance implies. Must be
 *  refused — the step rate is ~0. */
export async function buildBrokenSignPdf() {
  return makePdf((page, font, bold) => {
    let y = 782;
    page.drawText("PalmPay Account Statement", { x: 50, y, size: 16, font: bold });
    y = table(page, font, bold, y - 50, [50, 130, 370, 450, 520],
      ["Date", "Description", "Debit", "Credit", "Balance"],
      [
        ["05-Jan-2026", "Transfer from Adaeze Okafor", "850,000.00", "", "850,000.00"],
        ["06-Jan-2026", "SHOPRITE LEKKI", "", "42,500.00", "807,500.00"],
        ["07-Jan-2026", "DSTV Subscription", "", "15,700.00", "791,800.00"],
        ["08-Jan-2026", "Transfer to James Olaks", "", "120,000.00", "671,800.00"],
      ]);
  });
}

/** Most steps reconcile, but one row's balance is far off and never
 *  justified: step rate 0.6 (passes the step bar) while the cumulative
 *  drift hits 33% of volume. Must be refused — by the drift backstop. */
export async function buildBrokenDriftPdf() {
  return makePdf((page, font, bold) => {
    let y = 782;
    page.drawText("PalmPay Account Statement", { x: 50, y, size: 16, font: bold });
    y = table(page, font, bold, y - 50, [50, 130, 370, 450, 520],
      ["Date", "Description", "Debit", "Credit", "Balance"],
      [
        ["05-Jan-2026", "Salary", "", "50,000.00", "50,000.00"],
        ["06-Jan-2026", "SHOPRITE", "10,000.00", "", "40,000.00"],
        ["07-Jan-2026", "DSTV", "5,000.00", "", "35,000.00"],
        ["08-Jan-2026", "Transfer from Adaeze", "", "40,000.00", "35,000.00"],
        ["09-Jan-2026", "Bolt Ride", "10,000.00", "", "65,000.00"],
        ["10-Jan-2026", "Airtime", "5,000.00", "", "60,000.00"],
      ]);
  });
}

if (process.argv[1]?.endsWith("pdf-fixtures.mjs")) {
  const OUT = "/tmp/pdf-probe";
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, fx] of Object.entries(PDF_FIXTURES)) {
    fs.writeFileSync(`${OUT}/${name}`, await fx.build());
    console.log("wrote", name);
  }
  fs.writeFileSync(`${OUT}/corrupt.pdf`, await buildCorruptPdf());
  fs.writeFileSync(`${OUT}/blank.pdf`, await buildBlankPdf());
  fs.writeFileSync(`${OUT}/broken-sign.pdf`, await buildBrokenSignPdf());
  fs.writeFileSync(`${OUT}/broken-drift.pdf`, await buildBrokenDriftPdf());
  console.log("wrote corrupt.pdf, blank.pdf, broken-sign.pdf, broken-drift.pdf");
}
