/**
 * Internal-transfer detection — money moving between the account holder's
 * own pockets, not income or spending.
 *
 * Generic by design: nothing here is tied to one bank. The rules are
 * patterns, not a list of one bank's exact words:
 *  - funding-leg / wealth-pocket / auto-save labels (any bank's wording for
 *    money moving into or out of its own savings/wealth pocket)
 *  - transfers to the account holder's own name or account number, read
 *    from the statement's own header block (the "Account Name" /
 *    "Account Number" cells in the preamble rows above the header row)
 *
 * Rows the parser cannot place are NOT silently guessed as income or
 * spending: the caller shows the set-aside line on the review step, and
 * when no holder name/number could be read from the file, a plain note
 * says so.
 */

export interface Preamble {
  /** Account-holder name as written in the file, e.g. "ADA BYRON LOVELACE". */
  holderName?: string;
  /** Account number as written in the file, digits only. */
  accountNumber?: string;
}

/** Label cells that introduce the holder name / account number in a
 *  statement's title block. Any bank's wording for the same idea. */
const NAME_LABELS = /^(account\s+name|account\s+holder|customer\s+name|name)$/i;
const NUMBER_LABELS = /^(account\s+number|account\s+no\.?|acct\s+no\.?)$/i;

/**
 * Read the holder name and account number from the preamble rows above
 * the header row: a label cell ("Account Name") with its value in the
 * next cell of the same row. Scans the first ~10 rows; returns whatever
 * it finds (either field may be missing — the file may not have a title
 * block at all).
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
      if (!out.accountNumber && NUMBER_LABELS.test(cell)) {
        const digits = value.replace(/\D/g, "");
        if (digits.length >= 6) out.accountNumber = digits;
      }
    }
    if (out.holderName && out.accountNumber) break;
  }
  return out;
}

/**
 * Name forms of the holder that count as "the account holder" in a
 * narration: the full name as written, and the first + last name (banks
 * drop the middle name in transfer narrations). The surname alone is
 * NOT enough — money from a relative who shares the surname is real
 * income, not a transfer to yourself.
 */
export function holderNameForms(name: string): string[] {
  const tokens = name.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const forms = [name.trim()];
  if (tokens.length >= 2) {
    forms.push(`${tokens[0]} ${tokens[tokens.length - 1]}`);
  }
  return forms;
}

/**
 * Pattern family for a funding leg / wealth-pocket / auto-save move.
 * These are the shapes, not one bank's exact labels: a wealth or savings
 * pocket, an auto-save, a spend-and-save round-trip, a withdrawal back
 * out of a pocket and into the main account, a transfer to the holder's
 * own account.
 */
const INTERNAL_PATTERNS: RegExp[] = [
  /auto[\s-]?sav(e|ings?)/i, // auto-save, auto save, autosave
  /spend\s*(?:&|and)\s*sav(e|ings?)/i, // spend & save, spend and save
  /wealth/i, // OWealth and any bank's wealth pocket
  /savings?\s+(pocket|balance|account|deposit|fund|vault)/i, // savings pocket / balance / vault
  /withdrawal\s+(and|&)\s+payment/i, // pocket withdrawal paid back to the main account
  /transfer\s+to\s+(self|own|my)\s+account/i, // transfer to own account
  /own\s+account/i,
];

/** True when the narration reads as money moving between the holder's
 *  own accounts: a pocket/funding-leg label, or a mention of the holder's
 *  own name or account number. */
export function isInternalRow(narration: string, preamble: Preamble): boolean {
  const n = narration.trim();
  if (!n) return false;
  if (INTERNAL_PATTERNS.some((p) => p.test(n))) return true;
  const lower = n.toLowerCase();
  if (preamble.holderName) {
    for (const form of holderNameForms(preamble.holderName)) {
      if (form && lower.includes(form.toLowerCase())) return true;
    }
  }
  if (preamble.accountNumber && preamble.accountNumber.length >= 6) {
    const digits = n.replace(/\D/g, "");
    if (digits.includes(preamble.accountNumber)) return true;
    // The number as written (it may sit inside a longer digit run in the
    // narration, e.g. "Transfer to ... | 1234567890").
    if (lower.includes(preamble.accountNumber)) return true;
  }
  return false;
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
  for (const r of rows) {
    if (isInternalRow(narrationOf(r), preamble)) {
      internal.push(r);
      const a = amountOf(r);
      if (a > 0) internalIn += a;
      else internalOut += Math.abs(a);
    } else {
      real.push(r);
    }
  }
  return {
    real,
    internal,
    internalCount: internal.length,
    internalIn,
    internalOut,
  };
}
