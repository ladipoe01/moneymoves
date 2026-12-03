"use client";

import { ThemeToggle } from "@/lib/theme-mode";
import { UploadPanel } from "./UploadPanel";
import type { BankStats, CurrencyCode, Txn } from "@/lib/types";

export function Landing({
  currency,
  onCurrencyChange,
  onStoryReady,
  shared,
}: {
  currency: CurrencyCode;
  onCurrencyChange: (c: CurrencyCode) => void;
  onStoryReady: (args: { stats: BankStats; txns: Txn[] | null; year: number; isSample: boolean }) => void;
  shared: { score: string; grade: string; persona: string; year: string } | null;
}) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col px-4 md:px-6">
      <header className="flex items-center justify-between py-5">
        <div className="flex items-center gap-2.5">
          {/* MM monogram, money in motion */}
          <svg width="36" height="36" viewBox="0 0 64 64" role="img" aria-label="MoneyMoves logo">
            <rect width="64" height="64" rx="14" fill="#0E8A52" />
            <path d="M20 46 V24 L32 36 L44 24 V46" fill="none" stroke="#7ED9A7" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" transform="translate(4 -2)" />
            <path d="M14 46 V20 L28 34 L42 20 V46" fill="none" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" transform="translate(2 2)" />
          </svg>
          <span className="font-display text-xl font-black tracking-tight">MONEYMOVES</span>
        </div>
        <ThemeToggle />
      </header>

      {shared && (
        <div className="mb-6 rounded-3xl border-2 border-[#0E8A52] bg-[#0E8A52]/10 p-5 dark:bg-[#2FD07A]/10">
          <p className="font-mono text-[11px] font-bold tracking-[0.25em] uppercase opacity-70">
            Shared MoneyMoves · {shared.year}
          </p>
          <p className="mt-2 font-display text-3xl font-black">
            Bank Score {shared.score}/100 · Grade {shared.grade}
          </p>
          <p className="mt-1 text-lg">{shared.persona} — somebody's year in banking, wrapped.</p>
          <p className="mt-2 text-sm opacity-70">
            Upload your own statement below to see yours.
          </p>
        </div>
      )}

      <main className="flex flex-1 flex-col items-center pt-6 pb-16 md:pt-10">
        <p className="rounded-full border-2 border-black bg-white px-4 py-1.5 font-mono text-[11px] font-bold tracking-[0.2em] uppercase dark:border-white dark:bg-transparent">
          Your year in banking, wrapped
        </p>
        <h1 className="mt-6 max-w-3xl text-center font-display text-[13vw] leading-[0.9] font-black tracking-tighter md:text-8xl">
          YOUR MONEY
          <br />
          <span className="text-[#0E8A52] dark:text-[#2FD07A]">MOVED.</span>
          <br />
          HERE IS HOW.
        </h1>
        <p className="mt-5 max-w-xl text-center text-lg leading-relaxed text-black/70 dark:text-white/70">
          Upload your bank statement and get a 12-slide story of your year: what came in, what
          went out, your biggest spend, your late nights, your Bank Score and your persona.
        </p>

        <div className="mt-6 flex w-full max-w-2xl items-start gap-3 rounded-2xl border-2 border-[#0E8A52]/40 bg-[#0E8A52]/5 p-4 text-left dark:bg-[#2FD07A]/5">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0 text-[#0E8A52] dark:text-[#2FD07A]">
            <rect x="4" y="10" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="2" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <p className="text-sm leading-relaxed">
            <strong>Your statement never leaves your phone.</strong> The file is read and parsed
            entirely in your browser. There is no upload, no server copy, nothing sent anywhere.
            Close the tab and it is gone.
          </p>
        </div>

        <div className="mt-8 flex w-full justify-center">
          <UploadPanel
            currency={currency}
            onCurrencyChange={onCurrencyChange}
            onStoryReady={onStoryReady}
          />
        </div>

        <section className="mt-16 grid w-full gap-4 md:grid-cols-3">
          {[
            {
              n: "01",
              title: "Drop in your statement",
              body: "CSV from OPay, PalmPay, GTBank, Access, Zenith or any bank. Or paste the text, or type monthly totals.",
            },
            {
              n: "02",
              title: "We do the maths, in your browser",
              body: "Totals, top merchants, busiest month, late nights, weekend splits and a Bank Score. Nothing leaves the device.",
            },
            {
              n: "03",
              title: "Watch your year, hear it too",
              body: "A 12-slide story with a soundtrack matched to your persona, then a share link and a poster to keep.",
            },
          ].map((s) => (
            <div
              key={s.n}
              className="rounded-3xl border-2 border-black/15 bg-white p-5 dark:border-white/15 dark:bg-white/5"
            >
              <p className="font-mono text-xs font-bold tracking-widest text-[#0E8A52] dark:text-[#2FD07A]">
                {s.n}
              </p>
              <h3 className="mt-2 font-display text-xl font-black">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-black/70 dark:text-white/70">
                {s.body}
              </p>
            </div>
          ))}
        </section>

        <section className="mt-12 w-full rounded-3xl bg-[#0E8A52] p-6 text-white md:p-8 dark:bg-[#0B5C3A]">
          <h2 className="font-display text-3xl font-black md:text-4xl">
            Works with any bank. Real numbers only.
          </h2>
          <p className="mt-3 max-w-2xl leading-relaxed text-white/85">
            MoneyMoves is banking in general, not one bank's advert. If your export has a date, a
            description and amounts, it works. The demo story is clearly labelled Sample data and
            uses fictional numbers, so nobody mistakes it for real.
          </p>
          <p className="mt-4 font-mono text-xs font-bold tracking-widest uppercase opacity-70">
            Naira by default · $ € £ also available · Soundtrack synthesised live, no audio files
          </p>
        </section>
      </main>

      <footer className="flex flex-col items-center justify-between gap-3 border-t-2 border-black/10 py-6 font-mono text-xs font-bold tracking-wider uppercase md:flex-row dark:border-white/10">
        <span>© 2026 MoneyMoves</span>
        <a
          href="https://github.com/ladipoe01/moneymoves"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4 hover:text-[#0E8A52] dark:hover:text-[#2FD07A]"
        >
          github.com/ladipoe01/moneymoves
        </a>
        <span className="opacity-60">Your statement never leaves your phone</span>
      </footer>
    </div>
  );
}
