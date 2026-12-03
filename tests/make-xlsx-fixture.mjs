// Write an OPay-style .xlsx fixture for the browser checks:
// real Excel dates + debit/credit columns. Run: node tests/make-xlsx-fixture.mjs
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
  "Statement",
);
fs.writeFileSync("/tmp/mm-opay.xlsx", XLSX.write(wb, { bookType: "xlsx", type: "buffer" }));
console.log("wrote /tmp/mm-opay.xlsx");
