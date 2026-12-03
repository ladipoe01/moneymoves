/**
 * Internal-transfer detection — money moving between the account holder's
 * own pockets, not income or spending.
 *
 * Generic by design: nothing here is tied to one bank. The holder's name
 * comes from the statement's own header block (the "Account Name" cell in
 * the preamble rows above the header row); everything else is a pattern.
 *
 * The rule, exactly:
 *  1. Keyword — the narration contains "withdrawal and payment",
 *     "owealth", "spend & save" or "auto-save" (case-insensitive):
 *     a funding leg, a wealth/savings pocket, a spend-and-save
 *     round-trip, an auto-save. Money moving into or out of the bank's
 *     own savings pocket.
 *  2. Party segment — for narrations starting "Transfer from X" or
 *     "Transfer to X", X is the text after from/to up to the first "|".
 *     If X's word tokens contain BOTH the holder's first-name token AND
 *     last-name token, it is a transfer to the holder themself — even
 *     when the bank reorders the name ("OLAKANMI, OLADIPOPU ENOCH") or
 *     the destination is the holder's own wallet at another app
 *     (PalmPay, SmartCash, PiggyVest under their name). A namesake
 *     fails the test: a relative who shares the surname but not the
 *     first name ("OLAKANMI NAOMI OLAMIDE") is real income, not self.
 *  3. Reference tail — the part after the first "|" contains
 *     "frm {first}" or "from {first} {last}": the money came FROM the
 *     holder (e.g. "FRM Enoch Olakanmi"). This must NOT fire on
 *     "to {first}" — money TO the holder is income — or on
 *     "frm {other name}".
 *
 * Deliberately NOT rules, because they misread real rows:
 *  - Account numbers in narrations mean the account charged (airtime /
 *    data / betting purchases) or the destination account of money sent
 *    TO the holder — never "self". A transfer FROM a stranger that
 *    names the holder's account number as its destination is real
 *    income.
 *  - A bare phone number is not "self" either: airtime and mobile data
 *    bought for the holder's own number are real spending, not an
 *    internal transfer.
 *  - A substring name match anywhere in the narration is too greedy:
 *    a transfer FROM a relative whose narration mentions the holder as
 *    the recipient is real income.
 *
 * Rows the parser cannot place are NOT silently guessed as income or
 * spending: the caller shows the set-aside line on the review step, and
 * when no holder name could be read from the file, a plain note says so.
 */

export interface Preamble {
  /** Account-holder name as written in the file, e.g. "ADA BYRON LOVELACE". */
  holderName?: string;
}

/** Label cells that introduce the holder name in a statement's title
 *  block. Any bank's wording for the same idea. */
const NAME_LABELS = /^(account\s+name|account\s+holder|customer\s+name|name)$/i;

/**
 * Read the holder name from the preamble rows above the header row: a
 * label cell ("Account Name") with its value in the next cell of the
 * same row. Scans the first ~10 rows; returns whatever it finds (the
 * field may be missing — the file may not have a title block at all).
 */
export function extractPreamble(rows: string[][]): Preamble {
  const out: Preamble = {};
  for (const row of rows.slice(0, 10)) {
    for (let c = 0; c < row.length; c++) {
      const cell = (row[c] ?? "").trim();
      if (!cell) continue;
      const value = (row[c + 1] ?? "").trim();
      if (!value) continue;
      if (!out.holderName && NAME_LABELS.test(cell)) {
        out.holderName = value;
      }
    }
    if (out.holderName) break;
  }
  return out;
}

/** Lowercase word tokens of a string ("OLAKANMI, OLADIPOPU ENOCH" ->
 *  ["olakanmi", "oladipopu", "enoch"]). */
function wordTokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * First and last name tokens of the holder (middle names dropped —
 * banks drop them in transfer narrations). Null when the name has
 * fewer than two tokens, so no name rule can fire.
 */
export function holderNameTokens(name: string): { first: string; last: string } | null {
  const tokens = wordTokens(name);
  if (tokens.length < 2) return null;
  return { first: tokens[0], last: tokens[tokens.length - 1] };
}

/**
 * Rule 1 — pocket / funding-leg / auto-save labels. The four shapes,
 * not one bank's exact words.
 */
const KEYWORD_PATTERNS: RegExp[] = [
  /withdrawal\s+and\s+payment/i, // pocket withdrawal paid back to the main account
  /owealth/i, // OWealth and any bank's wealth pocket by that name
  /spend\s*&\s*save/i, // spend & save round-trip
  /auto-save/i, // auto-save
];

/** Rule 2 — the party segment of "Transfer from X" / "Transfer to X":
 *  the text after from/to, up to the first "|". Null when the narration
 *  is not a transfer of that shape. */
function partySegment(narration: string): string | null {
  const m = narration.trim().match(/^transfer\s+(?:from|to)\s+/i);
  if (!m) return null;
  const rest = narration.trim().slice(m[0].length);
  const bar = rest.indexOf("|");
  return (bar === -1 ? rest : rest.slice(0, bar)).trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Rule 3 — the reference tail (after the first "|") says the money
 *  came FROM the holder: "frm {first}" or "from {first} {last}". */
function tailIsFromHolder(narration: string, first: string, last: string): boolean {
  const bar = narration.indexOf("|");
  if (bar === -1) return false;
  const tail = narration.slice(bar + 1);
  const f = escapeRegExp(first);
  const l = escapeRegExp(last);
  return (
    new RegExp(`\\bfrm\\s+${f}\\b`, "i").test(tail) ||
    new RegExp(`\\bfrom\\s+${f}\\s+${l}\\b`, "i").test(tail)
  );
}

export type InternalReason = "keyword" | "party" | "tail";

export const INTERNAL_REASON_LABELS: Record<InternalReason, string> = {
  keyword: "Pocket & auto-save moves",
  party: "Transfers to yourself",
  tail: "Money from yourself",
};

/**
 * Why this row is internal, or null when it is real income/spending.
 * Checked in order: keyword, party segment, reference tail.
 */
export function internalReason(narration: string, preamble: Preamble): InternalReason | null {
  const n = narration.trim();
  if (!n) return null;
  if (KEYWORD_PATTERNS.some((p) => p.test(n))) return "keyword";
  const tokens = preamble.holderName ? holderNameTokens(preamble.holderName) : null;
  if (tokens) {
    const segment = partySegment(n);
    if (segment) {
      const segTokens = wordTokens(segment);
      if (segTokens.includes(tokens.first) && segTokens.includes(tokens.last)) {
        return "party";
      }
    }
    if (tailIsFromHolder(n, tokens.first, tokens.last)) return "tail";
  }
  return null;
}

/** True when the narration reads as money moving between the holder's
 *  own accounts. */
export function isInternalRow(narration: string, preamble: Preamble): boolean {
  return internalReason(narration, preamble) !== null;
}

export interface InternalReasonTotals {
  key: InternalReason;
  label: string;
  count: number;
  /** Money in among the rows set aside under this reason. */
  in: number;
  /** Money out among the rows set aside under this reason. */
  out: number;
}

export interface InternalSplit<T> {
  /** Rows that are real income/spending — the story is built from these. */
  real: T[];
  /** Rows set aside as internal transfers. */
  internal: T[];
  internalCount: number;
  /** Money in among the internal rows. */
  internalIn: number;
  /** Money out among the internal rows. */
  internalOut: number;
  /** The set-aside broken down by reason, in rule order. */
  reasons: InternalReasonTotals[];
}

/**
 * Split parsed rows into real and internal. `amountOf` reads the signed
 * amount (+in, −out) from a row of whatever shape the caller has.
 */
export function splitInternal<T>(
  rows: T[],
  preamble: Preamble,
  narrationOf: (r: T) => string,
  amountOf: (r: T) => number,
): InternalSplit<T> {
  const real: T[] = [];
  const internal: T[] = [];
  let internalIn = 0;
  let internalOut = 0;
  const byReason = new Map<InternalReason, InternalReasonTotals>();
  const reasonTotals = (key: InternalReason): InternalReasonTotals => {
    let t = byReason.get(key);
    if (!t) {
      t = { key, label: INTERNAL_REASON_LABELS[key], count: 0, in: 0, out: 0 };
      byReason.set(key, t);
    }
    return t;
  };
  for (const r of rows) {
    const reason = internalReason(narrationOf(r), preamble);
    if (reason) {
      internal.push(r);
      const a = amountOf(r);
      if (a > 0) internalIn += a;
      else internalOut += Math.abs(a);
      const t = reasonTotals(reason);
      t.count++;
      if (a > 0) t.in += a;
      else t.out += Math.abs(a);
    } else {
      real.push(r);
    }
  }
  const reasons = (["keyword", "party", "tail"] as InternalReason[])
    .map((k) => byReason.get(k))
    .filter((t): t is InternalReasonTotals => t !== undefined);
  return {
    real,
    internal,
    internalCount: internal.length,
    internalIn,
    internalOut,
    reasons,
  };
}
