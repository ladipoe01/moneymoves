/**
 * Sample-check: runs the REAL parser + stats engine (the same code the
 * browser runs) over the fictional sample CSV and asserts the story
 * numbers match the hand-computed values in src/lib/sample.ts.
 *
 * Run: node tests/sample-check.mjs   (Node 24 strips types natively)
 * Exit 0 = all checks pass.
 */
import { parseStatementCsv } from "../src/lib/csv.ts";
import { computeStats, computeStatsFromMonthly, categorise } from "../src/lib/stats.ts";
import { SAMPLE_CSV, SAMPLE_EXPECTED } from "../src/lib/sample.ts";
import { moodForPersona, describeMood } from "../src/lib/soundtrack.ts";

let failures = 0;
function check(name, actual, expected) {
  const ok = Object.is(actual, expected);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: got ${actual}, expected ${expected}`);
  if (!ok) failures++;
}

const result = parseStatementCsv(SAMPLE_CSV);
check("parsed rows", result.rows.length, SAMPLE_EXPECTED.rows);
check("auto-detected map", result.map !== null, true);

const txns = result.rows.map((r) => ({
  date: r.date,
  narration: r.narration,
  amount: r.amount,
  direction: r.amount >= 0 ? "in" : "out",
  hour: r.hour,
  category: "",
  merchant: null,
}));

const stats = computeStats(txns, 2026, "NGN");
check("total in", Math.round(stats.totalIn), SAMPLE_EXPECTED.totalIn);
check("total out", Math.round(stats.totalOut), SAMPLE_EXPECTED.totalOut);
check("net", Math.round(stats.net), SAMPLE_EXPECTED.net);
check("months active", stats.monthsActive, SAMPLE_EXPECTED.monthsActive);
check("biggest spend", Math.abs(stats.biggestSpend?.amount ?? 0), SAMPLE_EXPECTED.biggestSpend);
check("busiest month", stats.busiestMonth?.label, SAMPLE_EXPECTED.busiestMonth);
check("savings rate %", Math.round(stats.savingsRate * 1000) / 10, 72.2);
check("late-night share %", Math.round((stats.lateNightShare ?? 0) * 1000) / 10, 2.5);
check("weekend share %", Math.round(stats.weekendShare * 1000) / 10, 38.4);
check("top merchant", stats.topMerchant?.name, "Jumia Order");
check("top contact", stats.topContact?.name, "Adaeze Okafor");
check("top category", stats.categories[0]?.category, "Transfers");
check("score is a number 0-100", stats.grade.score >= 0 && stats.grade.score <= 100, true);
console.log(`INFO  score=${stats.grade.score} grade=${stats.grade.letter} persona=${stats.grade.persona.name}`);

// Invalid file: friendly empty result, no crash, no zeros-as-story.
const bad = parseStatementCsv("hello,world\nfoo,bar\n");
check("invalid file rows", bad.rows.length, 0);
check("invalid file has guidance", bad.notes.length > 0, true);

// Headerless file with dd/mm/yyyy dates still parses.
const headerless = parseStatementCsv("05/01/2026,Salary,,850000\n06/01/2026,SHOPRITE,42500,\n");
check("headerless rows", headerless.rows.length, 2);

// Manual monthly totals fallback.
const monthly = computeStatsFromMonthly(
  [
    { month: 0, in: 850000, out: 233700 },
    { month: 1, in: 850000, out: 201000 },
    { month: 2, in: 980000, out: 343700 },
  ],
  2026,
  "NGN",
);
check("monthly total in", Math.round(monthly.totalIn), 2680000);
check("monthly total out", Math.round(monthly.totalOut), 778400);
check("monthly is flagged", monthly.fromMonthlyTotals, true);
check("monthly busiest month", monthly.busiestMonth?.label, "March");

// Soundtrack: the two personas must sound different.
const big = describeMood(moodForPersona("The Big Spender"));
const low = describeMood(moodForPersona("The Saver"));
const night = describeMood(moodForPersona("The Night Owl"));
check("big spender mood", moodForPersona("The Big Spender"), "driving");
check("saver mood", moodForPersona("The Saver"), "chill");
check("night owl mood", moodForPersona("The Night Owl"), "night");
check("generous mood", moodForPersona("The Generous One"), "warm");
check("big vs low tempo differs", big.bpm !== low.bpm, true);
check("big tempo", big.bpm, 126);
check("low tempo", low.bpm, 72);
check("night tempo", night.bpm, 88);
check("big vs low wave differs", big.padWave !== low.padWave, true);

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
