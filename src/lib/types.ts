/** Shared types for MoneyMoves — everything is computed client-side from
 *  the user's own bank statement. No statement data ever leaves the browser. */

export type CurrencyCode = "NGN" | "USD" | "EUR" | "GBP";

export const CURRENCIES: { code: CurrencyCode; symbol: string; label: string }[] = [
  { code: "NGN", symbol: "₦", label: "Naira (₦)" },
  { code: "USD", symbol: "$", label: "US Dollar ($)" },
  { code: "EUR", symbol: "€", label: "Euro (€)" },
  { code: "GBP", symbol: "£", label: "British Pound (£)" },
];

export function currencySymbol(code: CurrencyCode): string {
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? "₦";
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const symbol = currencySymbol(currency);
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: abs < 100 && abs % 1 !== 0 ? 2 : 0,
  });
  return `${amount < 0 ? "-" : ""}${symbol}${formatted}`;
}

export function formatCompact(amount: number, currency: CurrencyCode): string {
  const symbol = currencySymbol(currency);
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) return `${symbol}${(amount / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${symbol}${(amount / 1_000).toFixed(1)}k`;
  return formatMoney(amount, currency);
}

/** One parsed statement row. `amount` is signed: +credit, −debit. */
export interface Txn {
  date: Date;
  /** Raw narration / description from the statement. */
  narration: string;
  /** Signed amount in the statement currency. */
  amount: number;
  /** "in" for credits, "out" for debits. */
  direction: "in" | "out";
  /** Hour of day 0–23 when the export carries a time, else null. */
  hour: number | null;
  category: string;
  /** Normalised merchant / counterparty name, when we can pull one out. */
  merchant: string | null;
}

export interface CategorySpend {
  category: string;
  total: number;
  count: number;
}

export interface MerchantStat {
  name: string;
  total: number;
  count: number;
}

export interface ContactStat {
  name: string;
  total: number;
  count: number;
}

/** One recipient of "Transfer to" spending: total sent, transfer count,
 *  and the biggest single transfer to them. */
export interface RecipientStat {
  name: string;
  total: number;
  count: number;
  biggest: number;
}

export interface MonthStat {
  month: number; // 0–11
  label: string;
  in: number;
  out: number;
}

export interface BankGrade {
  score: number; // 0–100
  letter: "S" | "A" | "B" | "C" | "D";
  persona: { name: string; tagline: string; summary: string };
  subs: {
    saving: number;
    consistency: number;
    balance: number;
    discipline: number;
  };
}

export interface BankStats {
  year: number;
  currency: CurrencyCode;
  txCount: number;
  totalIn: number;
  totalOut: number;
  net: number;
  savingsRate: number; // net / totalIn, 0–1 (can be negative)
  monthsActive: number;
  months: MonthStat[];
  categories: CategorySpend[]; // top 5, out only
  biggestSpend: Txn | null;
  busiestMonth: MonthStat | null;
  topMerchant: MerchantStat | null;
  topContact: ContactStat | null;
  /** Top 10 recipients of "Transfer to" spending, ranked by total sent. */
  topRecipients: RecipientStat[];
  lateNightShare: number | null; // share of out-spend 00:00–04:59, null when no time data
  lateNightTotal: number;
  weekendShare: number; // share of out-spend on Sat/Sun
  weekendTotal: number;
  weekdayTotal: number;
  grade: BankGrade;
  /** True when the numbers come from monthly totals only (no txn-level detail). */
  fromMonthlyTotals: boolean;
}

export const MONTH_LABELS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
