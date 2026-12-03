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
};

if (process.argv[1]?.endsWith("pdf-fixtures.mjs")) {
  const OUT = "/tmp/pdf-probe";
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, fx] of Object.entries(PDF_FIXTURES)) {
    fs.writeFileSync(`${OUT}/${name}`, await fx.build());
    console.log("wrote", name);
  }
  fs.writeFileSync(`${OUT}/corrupt.pdf`, await buildCorruptPdf());
  fs.writeFileSync(`${OUT}/blank.pdf`, await buildBlankPdf());
  console.log("wrote corrupt.pdf, blank.pdf");
}
