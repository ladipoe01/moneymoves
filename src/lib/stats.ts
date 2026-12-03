/**
 * MoneyMoves stats engine — everything here is computed from the user's own
 * parsed statement rows, in the browser. Nothing is hardcoded, nothing is
 * fetched. The Bank Score is a transparent formula (see gradeBank).
 */
import type {
  BankGrade, BankStats, CategorySpend, ContactStat, CurrencyCode,
  MerchantStat, MonthStat, RecipientStat, Txn,
} from "./types";
import { MONTH_LABELS, MONTH_SHORT } from "./types";

/* ------------------------------------------------------------------ */
/* Categorisation: simple keyword rules over the narration.            */
/* ------------------------------------------------------------------ */

export const CATEGORIES = [
  "Food & Groceries",
  "Transport",
  "Transfers",
  "Bills & Utilities",
  "Shopping",
  "Entertainment",
  "Health",
  "Other",
] as const;

const CATEGORY_KEYWORDS: { category: string; patterns: RegExp[] }[] = [
  {
    category: "Food & Groceries",
    patterns: [
      /shoprite|spar|market|grocery|supermarket|kfc|chicken republic|domino|pizza|burger|shawarma|restaurant|eatery|food|cafe|bakery|mr biggs|tfc|chicken|jollof|mama put|bukka|cold stone|ice cream/i,
    ],
  },
  {
    category: "Transport",
    patterns: [
      /bolt|uber|lagride|in.?drive|fuel|petrol|totalenergies|oando|nnpc|mobil|conoil|forte oil|bus|brt|danfo|airline|flight|aero|arik|air peace|parking|toll/i,
    ],
  },
  {
    category: "Transfers",
    patterns: [
      /transfer|trf|sent to|received from|to\s+[A-Z][A-Z ]+$/i,
      /opay|palmpay|kuda|moniepoint|piggyvest|flutterwave|paystack/i,
    ],
  },
  {
    category: "Bills & Utilities",
    patterns: [
      /dstv|gotv|showmax|electricity|ikeja electric|ekedc|ikedc|aedc|water|internet|spectranet|fibre|mtn|airtel|glo|9mobile|airtime|data|subscription|rent|landlord|service charge|maintenance/i,
    ],
  },
  {
    category: "Shopping",
    patterns: [
      /jumia|konga|zara|h&m|nike|adidas|amazon|aliexpress|temu|shein|boutique|fashion|mall|store|marketplace|konga|slot|phone|gadget/i,
    ],
  },
  {
    category: "Entertainment",
    patterns: [
      /netflix|spotify|cinema|filmhouse|genesis|movie|concert|show|club|bar|lounge|bet|sportybet|bet9ja|1xbet|lottery|game|playstation|xbox|apple music|audiomack|boomplay/i,
    ],
  },
  {
    category: "Health",
    patterns: [
      /pharmacy|hospital|clinic|health|medplus|healthplus|lab|diagnostic|dentist|gym|fitness/i,
    ],
  },
];

export function categorise(narration: string): string {
  for (const { category, patterns } of CATEGORY_KEYWORDS) {
    if (patterns.some((p) => p.test(narration))) return category;
  }
  return "Other";
}

/** Pull a merchant / counterparty name out of a narration, best effort. */
export function extractMerchant(narration: string): string | null {
  const s = narration.trim();
  if (!s) return null;
  // "POS PURCHASE - SHOPRITE LEKKI" / "Transfer to Adaeze Okafor" / "BOLT TRIP"
  const cleaned = s
    .replace(/^(POS|WEB|ATM|USSD|TRANSFER|TRF|DEBIT|CREDIT|PAYMENT|PURCHASE|NIP|INFLOW|OUTFLOW)[\s:\-–]*/i, "")
    .replace(/\b\d{4,}\b/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  // Keep up to 3 title-ish words; drop trailing ref codes.
  const name = words
    .slice(0, 3)
    .join(" ")
    .replace(/[^A-Za-z0-9&'’ .-]/g, "")
    .trim()
    .toLowerCase()
    .split(" ")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
  if (name.length < 2) return null;
  return name;
}

/** Pull a person's name out of a transfer narration ("Transfer to X"). */
export function extractContact(narration: string): string | null {
  const m = narration.match(
    /(?:transfer(?:red)?\s+to|trf\s+to|sent\s+to|paid\s+to|to)\s+([A-Za-z][A-Za-z'’.-]+(?:\s+[A-Za-z][A-Za-z'’.-]+){0,2})/i,
  );
  if (!m) return null;
  const name = m[1].trim();
  // Guard against "to Shoprite" style merchant names and refs.
  if (/shoprite|spar|jumia|bolt|dstv|netflix|mtn|airtel/i.test(name)) return null;
  return name
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Pull the recipient out of a "Transfer to X" narration: the party
 * segment after "Transfer to", up to the first "|". The name is kept
 * exactly as it appears in the statement (only trimmed). Anything that
 * is not a "Transfer to" row — airtime, betting, fees, card payments —
 * returns null and never counts as a recipient.
 */
export function extractRecipient(narration: string): string | null {
  const m = narration.match(/transfer\s+to\s+([^|]+)/i);
  if (!m) return null;
  const name = m[1].trim().replace(/\s+/g, " ");
  return name.length >= 2 ? name : null;
}

/* ------------------------------------------------------------------ */
/* Scoring                                                             */
/* ------------------------------------------------------------------ */

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));

/**
 * Bank Score 0-100, from four transparent sub-scores:
 *  - Saving (40): savings rate, net / total in. 20%+ saved = full marks.
 *  - Consistency (20): months with any activity, out of 12.
 *  - Balance (20): top category share of out-spend. Under 35% = full marks.
 *  - Discipline (20): late-night share of out-spend. Under 5% = full marks.
 * Monthly-totals input has no category / time data, so Balance and
 * Discipline fall back to neutral 50s and the score says so.
 */
export function gradeBank(s: Omit<BankStats, "grade">): BankGrade {
  const saving = clamp((s.savingsRate / 0.2) * 100);
  const consistency = clamp((s.monthsActive / 12) * 100);
  let balance: number;
  let discipline: number;
  if (s.fromMonthlyTotals) {
    balance = 50;
    discipline = 50;
  } else {
    const topShare = s.totalOut > 0 && s.categories.length > 0 ? s.categories[0].total / s.totalOut : 0;
    balance = clamp(((0.6 - topShare) / 0.6) * 100);
    const late = s.lateNightShare ?? 0;
    discipline = clamp(((0.2 - late) / 0.2) * 100);
  }
  const score = Math.round(saving * 0.4 + consistency * 0.2 + balance * 0.2 + discipline * 0.2);
  const letter: BankGrade["letter"] =
    score >= 85 ? "S" : score >= 70 ? "A" : score >= 55 ? "B" : score >= 40 ? "C" : "D";

  const persona = pickPersona(s, score);
  return {
    score,
    letter,
    persona,
    subs: {
      saving: Math.round(saving),
      consistency: Math.round(consistency),
      balance: Math.round(balance),
      discipline: Math.round(discipline),
    },
  };
}

function pickPersona(
  s: Omit<BankStats, "grade">,
  score: number,
): BankGrade["persona"] {
  const late = s.lateNightShare ?? 0;
  const topCat = s.categories[0]?.category;
  const weekendHeavy = s.weekendShare > 0.45;
  // How much of the year's spending one single transaction ate.
  const biggestShare =
    s.biggestSpend && s.totalOut > 0 ? Math.abs(s.biggestSpend.amount) / s.totalOut : 0;
  // Barely-there account: one or two transactions all year. (Kept at
  // two so small real files — a 3-transaction export still has a story
  // to tell — keep their normal persona.)
  if (s.txCount <= 2) {
    return {
      name: "The Ghost",
      tagline: "Your account barely woke up.",
      summary: "One or two transactions all year. Your money moved so quietly it left no trace.",
    };
  }
  if (s.savingsRate >= 0.25 && score >= 70) {
    return {
      name: "The Saver",
      tagline: "Future you says thanks.",
      summary: "You kept a quarter of everything that came in. Most people spend it all.",
    };
  }
  // Over 40% of spending after midnight: a stronger Night Owl.
  if (late >= 0.4) {
    return {
      name: "The Vampire",
      tagline: "Your money only comes out at night.",
      summary: "Nearly half your spending happens between midnight and 5am. Daylight never stood a chance.",
    };
  }
  if (late >= 0.15) {
    return {
      name: "The Night Owl",
      tagline: "Your money moves after midnight.",
      summary: "A big share of your spending happens between midnight and 5am. The city never sleeps, and neither does your account.",
    };
  }
  // One single spend ate half or more of the whole year — and there is
  // enough of a year here for that to mean something (more than five
  // transactions). A three-transaction file always has a "biggest" spend;
  // that is not a Baller.
  if (s.txCount > 5 && biggestShare >= 0.5) {
    return {
      name: "The Baller",
      tagline: "One purchase ate the year.",
      summary: "A single transaction took half of everything you spent. Go big or go home, and you went big.",
    };
  }
  if (topCat === "Transfers") {
    return {
      name: "The Generous One",
      tagline: "Everybody's plug.",
      summary: "Transfers are your biggest flow. Money passes through you to the people you care about.",
    };
  }
  if (topCat === "Food & Groceries") {
    return {
      name: "The Foodie",
      tagline: "Powered by jollof and snacks.",
      summary: "Food runs your budget. You eat well, and your statement proves it.",
    };
  }
  if (topCat === "Entertainment") {
    return {
      name: "The Main Character",
      tagline: "Life is a premiere.",
      summary: "Entertainment tops your spending. You pay for the good times, and you get them.",
    };
  }
  if (weekendHeavy) {
    return {
      name: "The Weekend Warrior",
      tagline: "Weekdays earn it, weekends spend it.",
      summary: "Your money waits for Saturday. The week is for work, the weekend is for living.",
    };
  }
  // Spent at least 1.5x what came in: a stronger Big Spender.
  if (s.savingsRate <= -0.5) {
    return {
      name: "The GigaSpender",
      tagline: "The money never stood a chance.",
      summary: "You spent half as much again as everything that came in. Legendary. Terrifying. Legendary.",
    };
  }
  if (s.savingsRate < 0) {
    return {
      name: "The Big Spender",
      tagline: "More went out than came in.",
      summary: "You spent more than you earned this year. Next year, the wrap can tell a different story.",
    };
  }
  return {
    name: "The Steady Hand",
    tagline: "No drama, just movement.",
    summary: "Balanced, consistent, unbothered. Your money moves, but it never panics.",
  };
}

/**
 * The wild-spend badge for the biggest-spend slide. Tied to the real
 * share of the year's spending one transaction took: null when the
 * biggest spend is ordinary, a callout when it dominates the year.
 */
export function wildSpendBadge(s: Pick<BankStats, "biggestSpend" | "totalOut">): string | null {
  if (!s.biggestSpend || s.totalOut <= 0) return null;
  const share = Math.abs(s.biggestSpend.amount) / s.totalOut;
  if (share >= 0.5) return "GIGASPEND";
  if (share >= 0.25) return "WILD SPEND";
  return null;
}

/* ------------------------------------------------------------------ */
/* Aggregation                                                         */
/* ------------------------------------------------------------------ */

export function computeStats(
  rawTxns: Txn[],
  year: number,
  currency: CurrencyCode,
): BankStats {
  const txns = rawTxns
    .filter((t) => t.date.getFullYear() === year)
    .map((t) => ({ ...t, category: categorise(t.narration), merchant: extractMerchant(t.narration) }));

  const months: MonthStat[] = MONTH_LABELS.map((label, i) => ({ month: i, label, in: 0, out: 0 }));
  let totalIn = 0;
  let totalOut = 0;
  let lateNightTotal = 0;
  let weekendTotal = 0;
  let weekdayTotal = 0;
  let timedOut = 0;
  const catMap = new Map<string, CategorySpend>();
  const merchMap = new Map<string, MerchantStat>();
  const contactMap = new Map<string, ContactStat>();
  const recipMap = new Map<string, { stat: RecipientStat; firstSeen: number }>();
  let biggestSpend: Txn | null = null;

  for (const t of txns) {
    const m = months[t.date.getMonth()];
    if (t.direction === "in") {
      totalIn += t.amount;
      m.in += t.amount;
    } else {
      const out = Math.abs(t.amount);
      totalOut += out;
      m.out += out;
      const day = t.date.getDay();
      if (day === 0 || day === 6) weekendTotal += out;
      else weekdayTotal += out;
      if (t.hour !== null) {
        timedOut += out;
        if (t.hour >= 0 && t.hour < 5) lateNightTotal += out;
      }
      const cat = catMap.get(t.category) ?? { category: t.category, total: 0, count: 0 };
      cat.total += out;
      cat.count++;
      catMap.set(t.category, cat);
      if (t.merchant) {
        const key = t.merchant.toLowerCase();
        const prev = merchMap.get(key) ?? { name: t.merchant, total: 0, count: 0 };
        prev.total += out;
        prev.count++;
        merchMap.set(key, prev);
      }
      const contact = extractContact(t.narration);
      if (contact) {
        const key = contact.toLowerCase();
        const prev = contactMap.get(key) ?? { name: contact, total: 0, count: 0 };
        prev.total += out;
        prev.count++;
        contactMap.set(key, prev);
      }
      // Top recipients: "Transfer to X" rows only, grouped by the party
      // segment. Same person under different casing counts once, under
      // the first spelling seen. Airtime, betting and fees never match.
      const recipient = extractRecipient(t.narration);
      if (recipient) {
        const key = recipient.toLowerCase();
        let entry = recipMap.get(key);
        if (!entry) {
          entry = { stat: { name: recipient, total: 0, count: 0, biggest: 0 }, firstSeen: recipMap.size };
          recipMap.set(key, entry);
        }
        entry.stat.total += out;
        entry.stat.count++;
        if (out > entry.stat.biggest) entry.stat.biggest = out;
      }
      if (!biggestSpend || out > Math.abs(biggestSpend.amount)) biggestSpend = t;
    }
  }

  const monthsActive = months.filter((m) => m.in > 0 || m.out > 0).length;
  const categories = [...catMap.values()].sort((a, b) => b.total - a.total).slice(0, 5);
  const merchants = [...merchMap.values()].sort((a, b) => b.count - a.count || b.total - a.total);
  const contacts = [...contactMap.values()].sort((a, b) => b.total - a.total);
  // Ranked by total sent; ties keep first-seen order (stable, deterministic).
  const topRecipients = [...recipMap.values()]
    .sort((a, b) => b.stat.total - a.stat.total || a.firstSeen - b.firstSeen)
    .slice(0, 10)
    .map((e) => e.stat);
  const busiestMonth = [...months].sort((a, b) => b.out - a.out)[0] ?? null;
  const net = totalIn - totalOut;
  const savingsRate = totalIn > 0 ? net / totalIn : 0;
  const lateNightShare = timedOut > 0 ? lateNightTotal / timedOut : null;
  const weekendShare = totalOut > 0 ? weekendTotal / totalOut : 0;

  const partial: Omit<BankStats, "grade"> = {
    year,
    currency,
    txCount: txns.length,
    totalIn,
    totalOut,
    net,
    savingsRate,
    monthsActive,
    months,
    categories,
    biggestSpend,
    busiestMonth: busiestMonth && busiestMonth.out > 0 ? busiestMonth : null,
    topMerchant: merchants[0] ?? null,
    topContact: contacts[0] ?? null,
    topRecipients,
    lateNightShare,
    lateNightTotal,
    weekendShare,
    weekendTotal,
    weekdayTotal,
    fromMonthlyTotals: false,
  };
  return { ...partial, grade: gradeBank(partial) };
}

/** Stats from manual monthly totals (no txn-level detail). */
export function computeStatsFromMonthly(
  monthly: { month: number; in: number; out: number }[],
  year: number,
  currency: CurrencyCode,
): BankStats {
  const months: MonthStat[] = MONTH_LABELS.map((label, i) => {
    const found = monthly.find((m) => m.month === i);
    return { month: i, label, in: found?.in ?? 0, out: found?.out ?? 0 };
  });
  const totalIn = months.reduce((s, m) => s + m.in, 0);
  const totalOut = months.reduce((s, m) => s + m.out, 0);
  const monthsActive = months.filter((m) => m.in > 0 || m.out > 0).length;
  const busiestMonth = [...months].sort((a, b) => b.out - a.out)[0] ?? null;
  const net = totalIn - totalOut;
  const txCount = monthly.filter((m) => m.in > 0 || m.out > 0).length;

  const partial: Omit<BankStats, "grade"> = {
    year,
    currency,
    txCount,
    totalIn,
    totalOut,
    net,
    savingsRate: totalIn > 0 ? net / totalIn : 0,
    monthsActive,
    months,
    categories: [],
    biggestSpend: null,
    busiestMonth: busiestMonth && busiestMonth.out > 0 ? busiestMonth : null,
    topMerchant: null,
    topContact: null,
    topRecipients: [],
    lateNightShare: null,
    lateNightTotal: 0,
    weekendShare: 0,
    weekendTotal: 0,
    weekdayTotal: totalOut,
    fromMonthlyTotals: true,
  };
  return { ...partial, grade: gradeBank(partial) };
}

/** Years present in a txn list, newest first. */
export function yearsInTxns(txns: Txn[]): number[] {
  const years = new Set(txns.map((t) => t.date.getFullYear()));
  return [...years].sort((a, b) => b - a);
}

export { MONTH_LABELS, MONTH_SHORT };
