// Write a two-sheet .xlsx fixture for the browser checks: a wallet sheet
// and a savings sheet, so the sheet picker shows. Run:
//   node tests/make-two-sheet-fixture.mjs
// Writes /tmp/mm-two-sheet.xlsx
import * as XLSX from "xlsx";
import * as fs from "node:fs";

const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.aoa_to_sheet([
    ["Date", "Description", "Debit", "Credit", "Balance"],
    [new Date(2026, 0, 5), "Transfer from Adaeze Okafor", null, 850000, 850000],
    [new Date(2026, 0, 6), "SHOPRITE LEKKI", 42500, null, 807500],
    [new Date(2026, 0, 7), "DSTV Subscription", 15700, null, 791800],
    [new Date(2026, 0, 8), "Transfer to James Olaks", 120000, null, 671800],
  ]),
  "Wallet Account Transactions",
);
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.aoa_to_sheet([
    ["Date", "Description", "Debit", "Credit", "Balance"],
    [new Date(2026, 0, 5), "OWealth Interest Earned", null, 230, 6923],
    [new Date(2026, 0, 6), "Auto-save to Wealth Balance", 5000, null, 1923],
    [new Date(2026, 0, 7), "Withdrawal Payout Returned", null, 9000, 10923],
  ]),
  "Savings Account Transactions",
);
fs.writeFileSync("/tmp/mm-two-sheet.xlsx", XLSX.write(wb, { bookType: "xlsx", type: "buffer" }));
console.log("wrote /tmp/mm-two-sheet.xlsx");
