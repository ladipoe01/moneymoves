"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { motion } from "framer-motion";
import type { BankStats, CurrencyCode, RecipientStat } from "@/lib/types";
import { formatMoney, formatCompact, MONTH_SHORT } from "@/lib/types";
import { wildSpendBadge } from "@/lib/stats";
import { EASE_IN_OUT } from "@/lib/motion";
import { CountUp } from "./CountUp";

/**
 * The 13-slide story (12 always, plus a Top 10 recipients slide whenever
 * the statement has "Transfer to" rows). Flat editorial slides: one accent
 * colour each, white ink on the colour, Archivo 900 numbers, JetBrains
 * Mono kickers, ghost words, film grain. Slides that need transaction-level
 * detail show a "locked" card when the story came from monthly totals only.
 */

export interface SlideControls {
  /** Called when a slide opens or closes an in-slide overlay (a
   *  recipient detail). The player pauses auto-advance while one is open. */
  onDetailOpen?: (open: boolean) => void;
}

export interface SlideDef {
  id: string;
  accent: string;
  /** Deep tone for the slide's dark mode twin (same hue, darker). */
  accentDark: string;
  /** Soundtrack intensity for this slide: 0 calm, 1 peak moment. */
  intensity: number;
  render: (
    stats: BankStats,
    currency: CurrencyCode,
    isSample: boolean,
    controls?: SlideControls,
  ) => ReactNode;
}

const fadeUp = {
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.9, ease: EASE_IN_OUT },
};

function Kicker({ children }: { children: ReactNode }) {
  return (
    <p className="font-mono text-[11px] font-bold tracking-[0.25em] uppercase opacity-80">
      {children}
    </p>
  );
}

function Ghost({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute bottom-0 left-0 font-display leading-none font-black tracking-tighter whitespace-nowrap text-white opacity-[0.07] select-none ${className ?? "text-[22vw] md:text-[11rem]"}`}
    >
      {children}
    </div>
  );
}

function BigNumber({ value, currency }: { value: number; currency: CurrencyCode }) {
  return (
    <div className="font-display text-[13vw] leading-[0.95] font-black tracking-tighter md:text-7xl">
      <CountUp value={value} format={(n) => formatMoney(Math.round(n), currency)} />
    </div>
  );
}

function LockedCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-6 max-w-md rounded-2xl border-2 border-dashed border-white/50 p-5">
      <p className="font-display text-2xl font-black">{title}</p>
      <p className="mt-2 text-base leading-relaxed text-white/85">{body}</p>
    </div>
  );
}

function SampleBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-mono text-[11px] font-bold tracking-widest text-black uppercase">
      Sample data
    </span>
  );
}

function spendThresholdJoke(amount: number): string {
  if (amount >= 5_000_000) return "₦5m in one move. Your account needs a minute.";
  if (amount >= 1_000_000) return "That's a whole million leaving in one go.";
  if (amount >= 500_000) return "Your bank app probably asked, are you sure?";
  if (amount >= 100_000) return "That was not a small small transaction.";
  if (amount >= 50_000) return "A quick tap with serious consequences.";
  if (amount >= 10_000) return "The little expenses are not looking little.";
  if (amount >= 1_000) return "Even the small moves made the highlight reel.";
  return "Every naira has a story.";
}


/**
 * The playful line on a recipient or merchant detail. Count only, never
 * the person's name or any real detail, so the same lines fit any
 * statement. The relationship line is earned: it only fires at 50+
 * transfers, so a twice-sent-to name never gets it.
 */
function recipientLine(count: number): string {
  if (count >= 50) return "You two are basically in a relationship now.";
  if (count >= 20) return "You send money here so often it should be a standing order.";
  if (count >= 5) return "A regular. The bank knows this name by heart now.";
  if (count >= 2) return "A few times now. This one is sticking around.";
  return "Just once, but once was enough to make the top 10.";
}

function recipientFooter(rank: number): string {
  if (rank === 1) return "Your most loyal spend";
  if (rank <= 3) return "Almost family";
  return "Top 10 circle";
}

/**
 * The Top 10 recipients slide. Each row is a button: tapping one opens a
 * full-slide detail in the merchant-slide language (kicker with the rank,
 * the name huge, count and total plus a playful line, biggest single send,
 * ghost word behind, footer label). The detail is an overlay state inside
 * this slide, not a new slide: the story counter never moves, and the
 * player pauses auto-advance while it is open (via controls.onDetailOpen).
 * Rows sit above the player's side tap zones (relative z-10) so the whole
 * row taps, not just its middle.
 */
function RecipientsSlide({
  stats,
  currency,
  isSample,
  accent,
  controls,
}: {
  stats: BankStats;
  currency: CurrencyCode;
  isSample: boolean;
  /** The slide's accent: the detail overlay paints the frame solid. */
  accent: string;
  controls?: SlideControls;
}) {
  const [expanded, setExpanded] = useState<number | null>(null);
  // No reset effect needed: the player remounts on an account or year
  // change (keyed by sheet + year), and a currency change keeps the
  // same people and ranks, so an open detail stays correct.

  const open = (i: number) => {
    setExpanded(i);
    controls?.onDetailOpen?.(true);
  };
  const close = () => {
    setExpanded(null);
    controls?.onDetailOpen?.(false);
  };

  const detail: { recipient: RecipientStat; rank: number } | null =
    expanded === null ? null : { recipient: stats.topRecipients[expanded], rank: expanded + 1 };

  return (
    <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
      <Ghost>TOP 10</Ghost>
      <div className="flex items-center justify-between">
        <Kicker>06 · Top 10 people you sent money to</Kicker>
        {isSample && <SampleBadge />}
      </div>
      <div className="w-full max-w-lg min-h-0 space-y-2.5 overflow-y-auto">
        {stats.topRecipients.map((r, i) => {
          const max = stats.topRecipients[0]?.total ?? 1;
          return (
            <motion.div
              key={r.name.toLowerCase()}
              {...fadeUp}
              transition={{ ...fadeUp.transition, delay: 0.1 + i * 0.07 }}
            >
              <button
                type="button"
                onClick={() => open(i)}
                aria-label={`See ${r.name}, rank ${i + 1}`}
                aria-expanded={expanded === i}
                className="relative z-10 block w-full rounded-xl p-1 text-left transition active:scale-[0.98] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-display text-base font-black md:text-lg">
                    {i + 1}. {r.name}
                  </span>
                  <span className="shrink-0 font-mono text-sm font-bold">
                    {formatMoney(r.total, currency)}
                  </span>
                </span>
                <span className="mt-1 flex items-center gap-2">
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/25">
                    <motion.span
                      className="block h-full rounded-full bg-white"
                      initial={{ width: 0 }}
                      animate={{ width: `${(r.total / max) * 100}%` }}
                      transition={{ duration: 1.0, ease: EASE_IN_OUT, delay: 0.25 + i * 0.07 }}
                    />
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-bold opacity-80">
                    {r.count} transfer{r.count === 1 ? "" : "s"}
                  </span>
                </span>
              </button>
            </motion.div>
          );
        })}
      </div>
      <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
        Your most-sent-to people · tap one to open it
      </p>

      {detail && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.45, ease: EASE_IN_OUT }}
          className="absolute inset-0 z-10 flex flex-col justify-between p-6 md:p-10"
          style={{ backgroundColor: accent }}
          role="dialog"
          aria-label={`${detail.recipient.name}, rank ${detail.rank}`}
        >
          <Ghost className="text-[28vw] md:text-[12rem]">
            {detail.recipient.name.split(" ")[0].toUpperCase()}
          </Ghost>
          <div className="flex items-center justify-between gap-2">
            <Kicker>
              {String(detail.rank).padStart(2, "0")} · Top recipient
            </Kicker>
            <div className="flex items-center gap-2">
              {isSample && <SampleBadge />}
              <button
                type="button"
                onClick={close}
                aria-label="Back to Top 10"
                className="shrink-0 rounded-full border-2 border-white/70 bg-white/10 px-3 py-1.5 font-mono text-[11px] font-bold tracking-wider text-white uppercase transition hover:bg-white/20 active:scale-95"
              >
                ← Back
              </button>
            </div>
          </div>
          <div>
            <h2 className="font-display text-[11vw] leading-[0.95] font-black tracking-tighter break-words md:text-6xl">
              {detail.recipient.name}
            </h2>
            <p className="mt-4 max-w-md text-xl leading-snug font-medium text-white/90">
              {detail.recipient.count} time{detail.recipient.count === 1 ? "" : "s"},{" "}
              {formatMoney(detail.recipient.total, currency)} in total.{" "}
              {recipientLine(detail.recipient.count)}
            </p>
            <p className="mt-3 max-w-md text-lg leading-snug font-medium text-white/85">
              Biggest single send: {formatMoney(detail.recipient.biggest, currency)}.
            </p>
          </div>
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            {recipientFooter(detail.rank)}
          </p>
        </motion.div>
      )}
    </div>
  );
}

export function buildSlides(stats?: BankStats): SlideDef[] {
  const slides: SlideDef[] = [
    {
      id: "cover",
      accent: "#0D9488",
      accentDark: "#0F766E",
      intensity: 0.2,
      render: (s, _c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>MOVES</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>MoneyMoves · {s.year}</Kicker>
            {isSample && <SampleBadge />}
          </div>
          <div>
            <h2 className="font-display text-[15vw] leading-[0.9] font-black tracking-tighter md:text-8xl">
              YOUR YEAR
              <br />
              IN BANKING
            </h2>
            <p className="mt-4 max-w-md text-lg leading-snug text-white/85">
              {s.txCount.toLocaleString()} transactions. One story. This is what your money did in{" "}
              {s.year}.
            </p>
          </div>
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            {isSample ? "Fictional demo numbers" : "Built from your statement"}
          </p>
        </div>
      ),
    },
    {
      id: "in",
      accent: "#00A86B",
      accentDark: "#067647",
      intensity: 0.3,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>IN</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>01 · Money in</Kicker>
            {isSample && <SampleBadge />}
          </div>
          <div>
            <BigNumber value={s.totalIn} currency={c} />
            <p className="mt-4 max-w-md text-xl leading-snug font-medium text-white/90">
              came into your account in {s.year}. Salary, transfers, all of it.
            </p>
          </div>
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            Across {s.monthsActive} active month{s.monthsActive === 1 ? "" : "s"}
          </p>
        </div>
      ),
    },
    {
      id: "out",
      accent: "#0E7C7B",
      accentDark: "#0A4F4E",
      intensity: 0.4,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>OUT</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>02 · Money out</Kicker>
            {isSample && <SampleBadge />}
          </div>
          <div>
            <BigNumber value={s.totalOut} currency={c} />
            <p className="mt-4 max-w-md text-xl leading-snug font-medium text-white/90">
              went back out again. Every bolt, every DSTV, every transfer.
            </p>
          </div>
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            That is {formatCompact(s.totalOut / Math.max(1, s.monthsActive), c)} a month, on average
          </p>
        </div>
      ),
    },
    {
      id: "net",
      accent: "#14532D",
      accentDark: "#0A2E18",
      intensity: 0.3,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>{s.net >= 0 ? "KEPT" : "OVER"}</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>03 · What you kept</Kicker>
            {isSample && <SampleBadge />}
          </div>
          <div>
            <BigNumber value={s.net} currency={c} />
            <p className="mt-4 max-w-md text-xl leading-snug font-medium text-white/90">
              {s.net >= 0
                ? `You kept ${(s.savingsRate * 100).toFixed(0)}% of everything that came in.`
                : `You spent ${(Math.abs(s.savingsRate) * 100).toFixed(0)}% more than you earned. Next year tells a different story.`}
            </p>
          </div>
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            Savings rate {(s.savingsRate * 100).toFixed(1)}%
          </p>
        </div>
      ),
    },
    {
      id: "categories",
      accent: "#C9A227",
      accentDark: "#7A5F0E",
      intensity: 0.4,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>TOP 5</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>04 · Where it went</Kicker>
            {isSample && <SampleBadge />}
          </div>
          {s.fromMonthlyTotals ? (
            <LockedCard
              title="Upload a statement to unlock this one"
              body="Monthly totals tell us how much moved, not what it was spent on. Drop in a CSV and this slide fills itself in."
            />
          ) : (
            <div className="w-full max-w-lg space-y-4">
              {s.categories.map((cat, i) => {
                const max = s.categories[0]?.total ?? 1;
                return (
                  <motion.div key={cat.category} {...fadeUp} transition={{ ...fadeUp.transition, delay: 0.15 + i * 0.12 }}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-display text-lg font-black md:text-xl">
                        {i + 1}. {cat.category}
                      </span>
                      <span className="font-mono text-sm font-bold">
                        {formatMoney(cat.total, c)}
                      </span>
                    </div>
                    <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-white/25">
                      <motion.div
                        className="h-full rounded-full bg-white"
                        initial={{ width: 0 }}
                        animate={{ width: `${(cat.total / max) * 100}%` }}
                        transition={{ duration: 1.2, ease: EASE_IN_OUT, delay: 0.3 + i * 0.12 }}
                      />
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            Top 5 spending categories
          </p>
        </div>
      ),
    },
    {
      id: "biggest",
      accent: "#B45309",
      accentDark: "#6B3410",
      intensity: 1,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>BIG</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>05 · Biggest single spend</Kicker>
            {isSample && <SampleBadge />}
          </div>
          {s.biggestSpend ? (
            <div>
              {wildSpendBadge(s) && (
                <span className="mb-4 inline-flex items-center rounded-full bg-[#7C3AED] px-4 py-1.5 font-mono text-xs font-black tracking-[0.2em] text-white uppercase shadow-[0_6px_20px_rgba(124,58,237,0.45)]">
                  {wildSpendBadge(s)}
                </span>
              )}
              <BigNumber value={Math.abs(s.biggestSpend.amount)} currency={c} />
              <p className="mt-4 max-w-md text-xl leading-snug font-medium text-white/90">
                on {s.biggestSpend.narration || "one transaction"}.{" "}
                {s.biggestSpend.date.toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}.
              </p>
              <p className="mt-3 text-lg font-bold text-white"> {spendThresholdJoke(Math.abs(s.biggestSpend.amount))}</p>
            </div>
          ) : (
            <LockedCard
              title="Upload a statement to unlock this one"
              body="Your biggest single spend lives in the transaction detail. Monthly totals can't see it."
            />
          )}
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            One transaction. No regrets.
          </p>
        </div>
      ),
    },
    {
      id: "recipients",
      accent: "#DB2777",
      accentDark: "#9D174D",
      intensity: 0.6,
      render: (s, c, isSample, controls) => (
        <RecipientsSlide stats={s} currency={c} isSample={isSample} accent="#DB2777" controls={controls} />
      ),
    },
    {
      id: "month",
      accent: "#2E7D32",
      accentDark: "#1B4D1F",
      intensity: 0.5,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>{s.busiestMonth ? MONTH_SHORT[s.busiestMonth.month].toUpperCase() : "YEAR"}</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>07 · Busiest month</Kicker>
            {isSample && <SampleBadge />}
          </div>
          <div>
            <h2 className="font-display text-[13vw] leading-[0.95] font-black tracking-tighter md:text-7xl">
              {s.busiestMonth ? s.busiestMonth.label : "—"}
            </h2>
            <p className="mt-4 max-w-md text-xl leading-snug font-medium text-white/90">
              {s.busiestMonth
                ? `You spent ${formatMoney(s.busiestMonth.out, c)} in ${s.busiestMonth.label}. Your wallet felt that one.`
                : "No spending months found."}
            </p>
            <div className="mt-6 flex h-20 items-end gap-1.5">
              {s.months.map((m) => {
                const max = Math.max(...s.months.map((x) => x.out), 1);
                return (
                  <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                    <div
                      className="w-full rounded-t bg-white/90"
                      style={{ height: `${Math.max(4, (m.out / max) * 64)}px` }}
                    />
                    <span className="font-mono text-[9px] font-bold opacity-70">
                      {MONTH_SHORT[m.month]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            Spending by month
          </p>
        </div>
      ),
    },
    {
      id: "merchant",
      accent: "#00897B",
      accentDark: "#00564F",
      intensity: 0.5,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>FAVE</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>08 · Most frequent merchant</Kicker>
            {isSample && <SampleBadge />}
          </div>
          {s.topMerchant ? (
            <div>
              <h2 className="font-display text-[11vw] leading-[0.95] font-black tracking-tighter md:text-6xl">
                {s.topMerchant.name}
              </h2>
              <p className="mt-4 max-w-md text-xl leading-snug font-medium text-white/90">
                {s.topMerchant.count} times, {formatMoney(s.topMerchant.total, c)} in total.{" "}
                {recipientLine(s.topMerchant.count)}
              </p>
            </div>
          ) : (
            <LockedCard
              title="Upload a statement to unlock this one"
              body="Your most-visited merchant is in the transaction detail. Monthly totals can't see it."
            />
          )}
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            Your most loyal spend
          </p>
        </div>
      ),
    },
    {
      id: "contact",
      accent: "#7C3AED",
      accentDark: "#4C1D95",
      intensity: 0.5,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>PLUG</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>09 · Top contact</Kicker>
            {isSample && <SampleBadge />}
          </div>
          {s.topContact ? (
            <div>
              <h2 className="font-display text-[11vw] leading-[0.95] font-black tracking-tighter md:text-6xl">
                {s.topContact.name}
              </h2>
              <p className="mt-4 max-w-md text-xl leading-snug font-medium text-white/90">
                {formatMoney(s.topContact.total, c)} sent in {s.topContact.count} transfer
                {s.topContact.count === 1 ? "" : "s"}. Everybody has a plug, and yours has a name.
              </p>
            </div>
          ) : (
            <LockedCard
              title="No transfers with a name found"
              body="This slide lights up when your statement has transfers to a named person. Monthly totals can't see them."
            />
          )}
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            Most money sent to one person
          </p>
        </div>
      ),
    },
    {
      id: "latenight",
      accent: "#1E3A5F",
      accentDark: "#0F1F33",
      intensity: 0.6,
      render: (s, _c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>2 AM</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>10 · After midnight</Kicker>
            {isSample && <SampleBadge />}
          </div>
          {s.lateNightShare === null ? (
            <LockedCard
              title="No time data in this statement"
              body="Your export didn't include transaction times, so we can't tell what moved after midnight. OPay and PalmPay exports usually do."
            />
          ) : (
            <div>
              <div className="font-display text-[13vw] leading-[0.95] font-black tracking-tighter md:text-7xl">
                <CountUp value={s.lateNightShare * 100} format={(n) => `${n.toFixed(1)}%`} />
              </div>
              <p className="mt-4 max-w-md text-xl leading-snug font-medium text-white/90">
                of your spending happened between midnight and 5am. The night shift is real.
              </p>
            </div>
          )}
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            Late-night share of spending
          </p>
        </div>
      ),
    },
    {
      id: "weekend",
      accent: "#65A30D",
      accentDark: "#3F6212",
      intensity: 0.4,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>WKD</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>11 · Weekend vs weekday</Kicker>
            {isSample && <SampleBadge />}
          </div>
          {s.fromMonthlyTotals ? (
            <LockedCard
              title="Upload a statement to unlock this one"
              body="Weekend vs weekday needs transaction dates. Monthly totals can't split the week."
            />
          ) : (
            <div className="w-full max-w-lg space-y-5">
              {[
                { label: "Weekend", total: s.weekendTotal },
                { label: "Weekday", total: s.weekdayTotal },
              ].map((row) => (
                <div key={row.label}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-display text-xl font-black">{row.label}</span>
                    <span className="font-mono text-sm font-bold">
                      {formatMoney(row.total, c)} ·{" "}
                      {s.totalOut > 0 ? ((row.total / s.totalOut) * 100).toFixed(0) : 0}%
                    </span>
                  </div>
                  <div className="mt-1 h-4 w-full overflow-hidden rounded-full bg-white/25">
                    <motion.div
                      className="h-full rounded-full bg-white"
                      initial={{ width: 0 }}
                      animate={{ width: `${s.totalOut > 0 ? (row.total / s.totalOut) * 100 : 0}%` }}
                      transition={{ duration: 1.2, ease: EASE_IN_OUT, delay: 0.3 }}
                    />
                  </div>
                </div>
              ))}
              <p className="text-lg leading-snug font-medium text-white/90">
                {s.weekendShare > 0.45
                  ? "Your money waits for Saturday."
                  : "Weekdays do most of the spending. The weekend is just the victory lap."}
              </p>
            </div>
          )}
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            Where the week goes
          </p>
        </div>
      ),
    },
    {
      id: "score",
      accent: "#0891B2",
      accentDark: "#0E7490",
      intensity: 0.7,
      render: (s, c, isSample) => (
        <div className="relative flex h-full flex-col justify-between p-6 md:p-10">
          <Ghost>{s.grade.letter}</Ghost>
          <div className="flex items-center justify-between">
            <Kicker>12 · Your Bank Score</Kicker>
            {isSample && <SampleBadge />}
          </div>
          <div>
            <div className="flex items-end gap-4">
              <div className="font-display text-[26vw] leading-[0.85] font-black tracking-tighter md:text-[9rem]">
                <CountUp value={s.grade.score} format={(n) => `${Math.round(n)}`} />
              </div>
              <div className="pb-3 md:pb-6">
                <div className="font-display text-4xl font-black md:text-5xl">
                  / 100 · {s.grade.letter}
                </div>
                <div className="mt-1 font-mono text-xs font-bold tracking-widest uppercase opacity-80">
                  {s.grade.persona.name}
                </div>
              </div>
            </div>
            <p className="mt-3 max-w-md text-xl leading-snug font-medium text-white/90">
              {s.grade.persona.tagline} {s.grade.persona.summary}
            </p>
            <div className="mt-5 grid max-w-md grid-cols-2 gap-2">
              {(
                [
                  ["Saving", s.grade.subs.saving],
                  ["Consistency", s.grade.subs.consistency],
                  ["Balance", s.grade.subs.balance],
                  ["Discipline", s.grade.subs.discipline],
                ] as const
              ).map(([label, val]) => (
                <div key={label} className="rounded-xl bg-white/15 px-3 py-2">
                  <div className="flex justify-between font-mono text-[11px] font-bold tracking-wider uppercase">
                    <span>{label}</span>
                    <span>{val}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/25">
                    <div className="h-full rounded-full bg-white" style={{ width: `${val}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 font-mono text-[11px] font-bold tracking-wider uppercase opacity-70">
              Score from savings rate, consistency, category balance, late-night discipline
            </p>
          </div>
          <p className="font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            {formatMoney(s.totalIn, c)} in · {formatMoney(s.totalOut, c)} out · {s.year}
          </p>
        </div>
      ),
    },
  ];
  // No "Transfer to" rows, no Top 10 slide: the story stays 12 slides
  // and never renders an empty ranked list.
  if (!stats || stats.topRecipients.length === 0) {
    return slides.filter((s) => s.id !== "recipients");
  }
  return slides;
}
