/**
 * Accuracy checks: the real-statement fixes.
 *
 * All fixtures are SYNTHETIC and fictional (invented person "Ada Byron
 * Lovelace", invented account numbers, invented amounts). Nothing here
 * comes from any real statement.
 *
 * - wrong-!ref .xlsx: the stored dimension starts below the real rows,
 *   header on row 7 under a title block — every row must come through
 * - header row search: the header is found wherever it sits, and the
 *   title block above it is preamble, not skipped data rows
 * - sparse credit column: a mostly-"--" credit column must not be
 *   outscored by the running-balance column
 * - two-sheet workbook: both transaction sheets parse, summary sheet
 *   does not count, per-sheet totals are right
 * - internal transfers: pocket / auto-save keywords, transfers whose
 *   party segment holds the holder's first AND last name (reordered
 *   names included), and reference tails saying the money came FROM the
 *   holder. Account numbers and bare phone numbers in narrations are
 *   NOT self; namesakes who share only the surname are real.
 * - a DIFFERENT imaginary bank (NordBank: different header names,
 *   different column order, header on row 1, one Amount + Type column)
 *   parses on the same generic path
 * - negative net: no NaN, score floored, honest persona
 * - the new personas (Ghost, Vampire, Baller, GigaSpender) fire on real
 *   thresholds, and the old eight still work
 * - top 10 recipients: "Transfer to X" out rows only, ranked by total
 *   sent, capped at 10, ties in first-seen order, airtime/betting/fees
 *   never count, empty when there are no transfers at all
 *
 * Run: npx tsx tests/accuracy-check.mjs   (via `npm test`)
 * Exit 0 = all checks pass.
 */
import * as XLSX from "xlsx";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { parseStatementCsv, parseStatementRows } from "../src/lib/csv.ts";
import { workbookToSheets, workbookToRows } from "../src/lib/xlsx.ts";
import {
  extractPreamble,
  holderNameTokens,
  isInternalRow,
  splitInternal,
} from "../src/lib/internal.ts";
import { computeStats, wildSpendBadge } from "../src/lib/stats.ts";

let failures = 0;
function check(name, actual, expected) {
  const ok = Object.is(actual, expected);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: got ${actual}, expected ${expected}`);
  if (!ok) failures++;
}
function totals(rows) {
  const totalIn = rows.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const totalOut = -rows.filter((r) => r.amount < 0).reduce((s, r) => s + r.amount, 0);
  return { totalIn, totalOut };
}
function toTxns(rows) {
  return rows.map((r) => ({
    date: r.date, narration: r.narration, amount: r.amount,
    direction: r.amount >= 0 ? "in" : "out", hour: r.hour, category: "", merchant: null,
  }));
}

// ------------------------------------------------------------------
// Wrong-!ref .xlsx, header on row 7 under a title block (OPay-shaped,
// fictional person and amounts). The stored dimension starts at row 10.
// Fixture built by tests/make-opay-shaped-fixture.py — its rows are:
//   title block rows 1-6 (one blank), header row 7, then 8 data rows:
//   self-transfer 292,500 out, Withdrawal and Payment 292,500 in,
//   Salary 500,000 in, SHOPRITE 120,000 out, Auto-save 50,000 out,
//   self-transfer 25,000 in, Adaeze 75,000 out, Chidi 200,000 in.
// Raw in 1,017,500 / out 537,500; internal 4 rows (317,500 in /
// 342,500 out); real in 700,000 / out 195,000.
// ------------------------------------------------------------------
const opayPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "opay-shaped-wrong-ref.xlsx");
const opayBuf = fs.readFileSync(opayPath);
const opaySheets = workbookToSheets(opayBuf.buffer.slice(opayBuf.byteOffset, opayBuf.byteOffset + opayBuf.byteLength));
check("wrong-!ref sheets", opaySheets.length, 1);
// One title row is blank, so it is dropped: 6 title + header + 8 data
// minus the blank row = 14 rows, header at index 5.
check("wrong-!ref raw rows recovered", opaySheets[0].rows.length, 14);
const opay = parseStatementRows(opaySheets[0].rows);
check("header found below title block", opay.headerRow, 5);
check("header maps Trans. Date", opay.map?.date, 0);
check("header maps Description", opay.map?.narration, 2);
check("header maps Debit", opay.map?.debit, 3);
check("header maps Credit", opay.map?.credit, 4);
check("header maps Balance", opay.map?.balance, 5);
check("title block not counted as skipped", opay.skipped, 0);
check("opay-shaped rows", opay.rows.length, 8);
check("opay-shaped raw in", totals(opay.rows).totalIn, 1017500);
check("opay-shaped raw out", totals(opay.rows).totalOut, 537500);
// The first data row (the self-transfer) must survive the !ref bug.
check("first data row present", opay.rows.some((r) => r.narration.includes("ADA BYRON LOVELACE") && r.amount === -292500), true);
check("preamble name read", opay.preamble?.holderName, "ADA BYRON LOVELACE");
const opaySplit = splitInternal(toTxns(opay.rows), opay.preamble ?? {}, (t) => t.narration, (t) => t.amount);
check("opay-shaped internal count", opaySplit.internalCount, 4);
check("opay-shaped internal in", opaySplit.internalIn, 317500);
check("opay-shaped internal out", opaySplit.internalOut, 342500);
check("opay-shaped real in", totals(opaySplit.real).totalIn, 700000);
check("opay-shaped real out", totals(opaySplit.real).totalOut, 195000);

// ------------------------------------------------------------------
// Sparse credit column: Credit is "--" on 8 of 10 rows. The balance
// column must never be read as credit (that once summed running
// balances as ₦482M of income).
// ------------------------------------------------------------------
const sparse = parseStatementCsv(
  [
    "Date,Description,Debit,Credit,Balance",
    "01 Jan 2026,Deposit,--,5000,85000",
    "02 Jan 2026,Withdrawal,10000,--,75000",
    "03 Jan 2026,Withdrawal,10000,--,65000",
    "04 Jan 2026,Withdrawal,10000,--,55000",
    "05 Jan 2026,Withdrawal,10000,--,45000",
    "06 Jan 2026,Withdrawal,10000,--,35000",
    "07 Jan 2026,Withdrawal,10000,--,25000",
    "08 Jan 2026,Withdrawal,10000,--,15000",
    "09 Jan 2026,Withdrawal,10000,--,5000",
    "10 Jan 2026,Deposit,--,5000,10000",
  ].join("\n"),
);
check("sparse credit column is credit", sparse.map?.credit, 3);
check("sparse balance column is balance", sparse.map?.balance, 4);
check("sparse rows", sparse.rows.length, 10);
check("sparse in is credits, not balances", totals(sparse.rows).totalIn, 10000);
check("sparse out", totals(sparse.rows).totalOut, 80000);

// ------------------------------------------------------------------
// Two-sheet workbook: wallet + savings + a summary sheet that must
// not count as an account.
// ------------------------------------------------------------------
const wbTwo = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  wbTwo,
  XLSX.utils.aoa_to_sheet([
    ["Date", "Description", "Debit", "Credit", "Balance"],
    [new Date(2026, 0, 5), "Transfer from Adaeze Okafor", null, 850000, 850000],
    [new Date(2026, 0, 6), "SHOPRITE LEKKI", 42500, null, 807500],
  ]),
  "Wallet Account Transactions",
);
XLSX.utils.book_append_sheet(
  wbTwo,
  XLSX.utils.aoa_to_sheet([
    ["Date", "Description", "Debit", "Credit", "Balance"],
    [new Date(2026, 0, 5), "Wealth Interest Earned", null, 230, 6923],
    [new Date(2026, 0, 6), "Auto-save to Wealth Balance", 5000, null, 1923],
  ]),
  "Savings Account Transactions",
);
XLSX.utils.book_append_sheet(wbTwo, XLSX.utils.aoa_to_sheet([["Summary"], ["Total in", 850000]]), "Summary");
const twoSheets = workbookToSheets(XLSX.write(wbTwo, { bookType: "xlsx", type: "array" }));
check("two-sheet workbook sheets", twoSheets.length, 3);
const twoParsed = twoSheets.map((s) => ({ name: s.name, res: parseStatementRows(s.rows) }));
const twoTxn = twoParsed.filter((p) => p.res.rows.length > 0);
check("two-sheet transaction sheets", twoTxn.length, 2);
check("summary sheet has no txns", twoParsed.find((p) => p.name === "Summary")?.res.rows.length, 0);
check("wallet sheet in", totals(twoTxn.find((p) => p.name.startsWith("Wallet"))?.res.rows ?? []).totalIn, 850000);
check("savings sheet out", totals(twoTxn.find((p) => p.name.startsWith("Savings"))?.res.rows ?? []).totalOut, 5000);
// workbookToRows (single-sheet path) still picks the largest sheet.
const twoLargest = parseStatementRows(workbookToRows(XLSX.write(wbTwo, { bookType: "xlsx", type: "array" })));
check("workbookToRows still largest sheet", twoLargest.rows.length, 2);

// ------------------------------------------------------------------
// Internal-transfer detection: patterns, own name, own number.
// ------------------------------------------------------------------
const preamble = extractPreamble([
  ["Account Name", "ADA BYRON LOVELACE", "Account Number", "1234567890"],
]);
check("preamble name", preamble.holderName, "ADA BYRON LOVELACE");
check("preamble has no account number field", preamble.accountNumber, undefined);
check("holder tokens drop the middle name", JSON.stringify(holderNameTokens("ADA BYRON LOVELACE")), JSON.stringify({ first: "ada", last: "lovelace" }));
check("holder tokens need two tokens", holderNameTokens("ADA"), null);
const internalCases = [
  ["Withdrawal and Payment", true],
  ["Auto-save to Wealth Balance", true],
  ["Spend & Save Deposit", true],
  ["OWealth Interest Earned", true],
  ["Transfer to ADA BYRON LOVELACE | TestPay", true], // full name in party
  ["Transfer from ADA LOVELACE | TestBank", true], // first + last name in party
  ["Transfer to Ada Lovelace | TestPay", true], // case-insensitive
  ["Transfer to LOVELACE, ADA BYRON | TestBank", true], // reordered name
  ["Transfer to Ada Lovelace", true], // party with no reference tail
  ["Transfer from Spenda | PalmPay | 888****060 | FRM Ada Lovelace okay", true], // tail: money FROM the holder
  ["Transfer from Spenda | PalmPay | 888****060 | FRM Ada Lovelace", true], // tail: frm first + last
  ["Transfer to Someone | 1234567890", false], // account number is the destination, not self
  ["Transfer from Felicia Kelechi Onyesom | TestPay | 1234567890", false], // stranger naming the holder's number as destination: real income
  ["Transfer from LOVELACE NAOMI AMARA | First Bank", false], // namesake: surname only, no first name
  ["Transfer from OLANREWAJU MOSES LOVELACE | Zenith Bank", false], // surname only in party
  ["Transfer to LOVELACE, John", false], // surname alone is not enough
  ["Transfer from Naomi Amara | First Bank | 310****123 | to Ada Lovelace", false], // tail "to Ada": money TO the holder is income
  ["Transfer from Adaeze Okafor | TestBank | to Ada Lovelace", false], // party is another person, tail is "to"
  ["Transfer from Spenda | PalmPay | 888****060 | FRM Chidi Nwosu", false], // tail frm another name
  ["Transfer to Adaeze Okafor", false], // another person
  ["Transfer from Chidi Nwosu", false], // another person
  ["Airtime | 09012345678 | MTN", false], // phone only, no name
  ["Airtime Purchase | 09012345678", false], // airtime for the holder's own number is real spending
  ["SHOPRITE LEKKI", false],
];
for (const [narr, want] of internalCases) {
  check(`internal: ${narr}`, isInternalRow(narr, preamble), want);
}
// No preamble at all: keyword rules still work, name rules cannot fire.
check("no preamble keyword still internal", isInternalRow("Auto-save to Wealth Balance", {}), true);
check("no preamble name cannot fire", isInternalRow("Transfer to ADA LOVELACE", {}), false);

// ------------------------------------------------------------------
// A DIFFERENT imaginary bank (NordBank): different header names,
// different column order, header on row 1, one Amount + Type column.
// ------------------------------------------------------------------
const nord = parseStatementCsv(
  [
    "Posting Date,Details,Amount,Type",
    "05-Jan-2026,Salary — NordCorp,850000,Credit",
    "06-Jan-2026,ICA Supermarket,42500,Debit",
    "07-Jan-2026,Netflix,15700,Debit",
  ].join("\n"),
);
check("nordbank rows", nord.rows.length, 3);
check("nordbank date col", nord.map?.date, 0);
check("nordbank narration col", nord.map?.narration, 1);
check("nordbank amount col", nord.map?.amount, 2);
check("nordbank type col", nord.map?.type, 3);
check("nordbank in", totals(nord.rows).totalIn, 850000);
check("nordbank out", totals(nord.rows).totalOut, 58200);

// ------------------------------------------------------------------
// Negative net: score floored, no NaN, honest persona.
// ------------------------------------------------------------------
const neg = computeStats(
  toTxns(
    parseStatementRows([
      ["Date", "Description", "Debit", "Credit"],
      ["05 Jan 2026", "Salary", "", "500000"],
      ["06 Jan 2026", "AMAZON ORDER", "150000", ""],
      ["07 Jan 2026", "AMAZON ORDER", "150000", ""],
      ["08 Jan 2026", "AMAZON ORDER", "150000", ""],
      ["09 Jan 2026", "AMAZON ORDER", "150000", ""],
    ]).rows,
  ),
  2026,
  "NGN",
);
check("negative net", Math.round(neg.net), -100000);
check("negative savings rate", Math.round(neg.savingsRate * 100), -20);
check("negative score in range", neg.grade.score >= 0 && neg.grade.score <= 100, true);
check("negative score is a number", Number.isNaN(neg.grade.score), false);
check("moderate negative is Big Spender", neg.grade.persona.name, "The Big Spender");

// ------------------------------------------------------------------
// New personas, each on a real threshold.
// ------------------------------------------------------------------
function personaTxns(spec) {
  // spec: [date, narration, amount, hour?] — amount > 0 is in, < 0 is out
  const rows = [["Date", "Description", "Debit", "Credit"]];
  for (const [date, narr, amt, hour] of spec) {
    const d = hour !== undefined ? `${date} ${String(hour).padStart(2, "0")}:15:00` : date;
    rows.push([d, narr, amt < 0 ? String(-amt) : "", amt > 0 ? String(amt) : ""]);
  }
  return computeStats(toTxns(parseStatementRows(rows).rows), 2026, "NGN");
}

// GigaSpender: spent 2x what came in, no single spend dominating.
const giga = personaTxns([
  ["05 Jan 2026", "Salary", 100000],
  ["05 Jan 2026", "AMAZON ORDER", -20000, 10],
  ["06 Jan 2026", "AMAZON ORDER", -20000, 11],
  ["07 Jan 2026", "AMAZON ORDER", -20000, 12],
  ["08 Jan 2026", "AMAZON ORDER", -20000, 13],
  ["09 Jan 2026", "AMAZON ORDER", -20000, 14],
  ["12 Jan 2026", "AMAZON ORDER", -20000, 10],
  ["13 Jan 2026", "AMAZON ORDER", -20000, 11],
  ["14 Jan 2026", "AMAZON ORDER", -20000, 12],
  ["15 Jan 2026", "AMAZON ORDER", -20000, 13],
  ["16 Jan 2026", "AMAZON ORDER", -20000, 14],
]);
check("gigaspend savings rate", Math.round(giga.savingsRate * 100), -100);
check("gigaspend persona", giga.grade.persona.name, "The GigaSpender");

// Baller: one spend ate more than half the year.
const baller = personaTxns([
  ["05 Jan 2026", "Salary", 1000000],
  ["06 Jan 2026", "AMAZON ORDER", -350000, 12],
  ["07 Jan 2026", "AMAZON ORDER", -75000, 12],
  ["08 Jan 2026", "AMAZON ORDER", -75000, 12],
  ["09 Jan 2026", "AMAZON ORDER", -75000, 12],
  ["12 Jan 2026", "AMAZON ORDER", -75000, 12],
]);
check("baller persona", baller.grade.persona.name, "The Baller");

// Ghost: barely any transactions at all (one salary in, one spend out).
const ghost = personaTxns([
  ["05 Jan 2026", "Salary", 500000],
  ["06 Jan 2026", "AMAZON ORDER", -20000, 12],
]);
check("ghost persona", ghost.grade.persona.name, "The Ghost");

// Vampire: over 40% of spending after midnight.
const vamp = personaTxns([
  ["05 Jan 2026", "Salary", 500000],
  ["05 Jan 2026", "AMAZON ORDER", -10000, 14],
  ["06 Jan 2026", "AMAZON ORDER", -10000, 15],
  ["07 Jan 2026", "AMAZON ORDER", -20000, 1],
  ["08 Jan 2026", "AMAZON ORDER", -30000, 2],
  ["09 Jan 2026", "AMAZON ORDER", -30000, 3],
]);
check("vampire persona", vamp.grade.persona.name, "The Vampire");

// Night Owl and Weekend Warrior (existing) still fire on their thresholds.
const owl = personaTxns([
  ["05 Jan 2026", "Salary", 500000],
  ["05 Jan 2026", "AMAZON ORDER", -80000, 14],
  ["06 Jan 2026", "AMAZON ORDER", -80000, 15],
  ["07 Jan 2026", "AMAZON ORDER", -80000, 16],
  ["08 Jan 2026", "AMAZON ORDER", -80000, 17],
  ["09 Jan 2026", "AMAZON ORDER", -80000, 2],
]);
check("night owl still works", owl.grade.persona.name, "The Night Owl");

const warrior = personaTxns([
  ["05 Jan 2026", "Salary", 350000],
  ["03 Jan 2026", "AMAZON ORDER", -50000, 12], // Saturday
  ["04 Jan 2026", "AMAZON ORDER", -50000, 12], // Sunday
  ["10 Jan 2026", "AMAZON ORDER", -50000, 12], // Saturday
  ["11 Jan 2026", "AMAZON ORDER", -50000, 12], // Sunday
  ["05 Jan 2026", "AMAZON ORDER", -50000, 12], // Monday
  ["06 Jan 2026", "AMAZON ORDER", -50000, 12], // Tuesday
]);
check("weekend warrior still works", warrior.grade.persona.name, "The Weekend Warrior");

// Wild-spend badge: tied to the biggest spend's real share of the year.
check("wild badge none", wildSpendBadge({ biggestSpend: { amount: -10000 }, totalOut: 100000 }), null);
check("wild badge wild", wildSpendBadge({ biggestSpend: { amount: -30000 }, totalOut: 100000 }), "WILD SPEND");
check("wild badge giga", wildSpendBadge({ biggestSpend: { amount: -60000 }, totalOut: 100000 }), "GIGASPEND");

// ------------------------------------------------------------------
// Top 10 recipients: "Transfer to X" out rows only, ranked by total
// sent. Fictional names throughout.
// ------------------------------------------------------------------
import { extractRecipient } from "../src/lib/stats.ts";

check("recipient plain", extractRecipient("Transfer to Adaeze Okafor"), "Adaeze Okafor");
check("recipient cuts bank clutter", extractRecipient("Transfer to Adaeze Okafor | OPay | 9031112222"), "Adaeze Okafor");
check("recipient case-insensitive", extractRecipient("TRANSFER TO Funke Ade"), "Funke Ade");
check("recipient airtime is null", extractRecipient("Airtime | 9031112222 | MTN"), null);
check("recipient betting is null", extractRecipient("Betting | 9031112222 | SPORTYBET"), null);
check("recipient fee is null", extractRecipient("Stamp Duty"), null);
check("recipient bare transfer is null", extractRecipient("Transfer to"), null);
check("recipient transfer-in is null", extractRecipient("Transfer from Adaeze Okafor"), null);

const recip = personaTxns([
  ["05 Jan 2026", "Salary", 2000000],
  ["06 Jan 2026", "Transfer to Chidi Eze | OPay | 9011111111", -120000, 12],
  ["07 Jan 2026", "Transfer to Chidi Eze | OPay | 9011111111", -30000, 12],
  ["08 Jan 2026", "Transfer to Funke Ade", -110000, 12],
  ["09 Jan 2026", "Transfer to Tunde Bakare", -100000, 12],
  ["12 Jan 2026", "Airtime | 9011111111 | MTN", -5000, 12],
  ["13 Jan 2026", "Betting | 9011111111 | SPORTYBET", -8000, 12],
  ["14 Jan 2026", "Transfer to Ngozi Obi", -90000, 12],
  ["15 Jan 2026", "Transfer to Emeka Nwosu", -80000, 12],
  ["16 Jan 2026", "Transfer to Aisha Bello", -70000, 12],
  ["19 Jan 2026", "Transfer to Yusuf Danladi", -60000, 12],
  ["20 Jan 2026", "Transfer to Kemi Alao", -50000, 12],
  ["21 Jan 2026", "Transfer to Ibrahim Musa", -40000, 12],
  ["22 Jan 2026", "Transfer to Tolu Ajayi", -30000, 12],
  ["23 Jan 2026", "Transfer to Sade Ogun", -20000, 12],
  ["26 Jan 2026", "Transfer to Bola Adeyemi", -10000, 12],
]);
check("recipients capped at 10", recip.topRecipients.length, 10);
check("recipients rank 1", recip.topRecipients[0].name, "Chidi Eze");
check("recipients rank 1 total", recip.topRecipients[0].total, 150000);
check("recipients rank 1 count", recip.topRecipients[0].count, 2);
check("recipients rank 1 biggest", recip.topRecipients[0].biggest, 120000);
check("recipients rank 2 biggest", recip.topRecipients[1].biggest, 110000);
check("recipients rank 2", recip.topRecipients[1].name, "Funke Ade");
check("recipients rank 10", recip.topRecipients[9].name, "Tolu Ajayi");
check("recipients 11th cut", recip.topRecipients.some((r) => r.name === "Sade Ogun"), false);
check("recipients 12th cut", recip.topRecipients.some((r) => r.name === "Bola Adeyemi"), false);
check("recipients exclude airtime", recip.topRecipients.some((r) => /airtime|betting/i.test(r.name)), false);

// Same person, different casing, counts once under the first spelling.
const recipCase = personaTxns([
  ["05 Jan 2026", "Salary", 1000000],
  ["06 Jan 2026", "Transfer to Adaeze Okafor", -50000, 12],
  ["07 Jan 2026", "Transfer to ADAEZE OKAFOR", -25000, 12],
]);
check("recipients case merge count", recipCase.topRecipients.length, 1);
check("recipients case merge total", recipCase.topRecipients[0].total, 75000);
check("recipients case merge name", recipCase.topRecipients[0].name, "Adaeze Okafor");
check("recipients case merge biggest", recipCase.topRecipients[0].biggest, 50000);

// Ties keep first-seen order.
const recipTie = personaTxns([
  ["05 Jan 2026", "Salary", 1000000],
  ["06 Jan 2026", "Transfer to Zara Musa", -40000, 12],
  ["07 Jan 2026", "Transfer to Yemi Cole", -40000, 12],
  ["08 Jan 2026", "Transfer to Xola Bello", -40000, 12],
]);
check("recipients tie order", recipTie.topRecipients.map((r) => r.name).join(","), "Zara Musa,Yemi Cole,Xola Bello");

// Fewer than 10 recipients: show what exists.
const recipFew = personaTxns([
  ["05 Jan 2026", "Salary", 1000000],
  ["06 Jan 2026", "Transfer to Adaeze Okafor", -50000, 12],
  ["07 Jan 2026", "Transfer to Mama", -100000, 12],
]);
check("recipients few count", recipFew.topRecipients.length, 2);
check("recipients few rank 1", recipFew.topRecipients[0].name, "Mama");

// No transfer rows at all: empty list, never an empty slide.
const recipNone = personaTxns([
  ["05 Jan 2026", "Salary", 1000000],
  ["06 Jan 2026", "SHOPRITE LEKKI", -50000, 12],
  ["07 Jan 2026", "DSTV", -20000, 12],
]);
check("recipients none empty", recipNone.topRecipients.length, 0);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
