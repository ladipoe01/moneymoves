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
          {/* MM monogram, money in motion — gradient tile */}
          <svg width="36" height="36" viewBox="0 0 64 64" role="img" aria-label="MoneyMoves logo">
            <defs>
              <linearGradient id="mm-logo-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#2FD07A" />
                <stop offset="0.5" stopColor="#0E8A52" />
                <stop offset="1" stopColor="#C9A227" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="14" fill="url(#mm-logo-grad)" />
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

      <main className="flex flex-1 flex-col items-center pt-10 pb-16 md:pt-16">
        <h1 className="max-w-3xl text-center font-display text-[13vw] leading-[0.9] font-black tracking-tighter md:text-8xl">
          YOUR MONEY
          <br />
          <span className="mm-grad-text">MOVED.</span>
          <br />
          HERE IS HOW.
        </h1>
        <p className="mt-5 max-w-xl text-center text-lg leading-relaxed text-black/70 dark:text-white/70">
          Upload your bank statement, CSV, Excel or PDF, and get a 12-slide story of your
          year: what came in, what went out, your biggest spend, your late nights, your
          Bank Score and your persona.
        </p>

        <div className="mm-grad mt-6 w-full max-w-2xl rounded-2xl p-[2px]">
          <div className="flex items-start gap-3 rounded-[14px] bg-white p-4 text-left dark:bg-[#0D1F16]">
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
        </div>

        <div className="mt-10 flex w-full justify-center">
          <UploadPanel
            currency={currency}
            onCurrencyChange={onCurrencyChange}
            onStoryReady={onStoryReady}
          />
        </div>
      </main>

      <footer className="flex flex-col items-center justify-between gap-3 border-t-2 border-black/10 py-6 font-mono text-xs font-bold tracking-wider uppercase md:flex-row dark:border-white/10">
        <span>
          © 2026 <span className="mm-grad-text">MoneyMoves</span>
        </span>
        <a
          href="https://github.com/ladipoe01/moneymoves"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4 hover:text-[#0E8A52] dark:hover:text-[#2FD07A]"
        >
          github.com/ladipoe01/moneymoves
        </a>
      </footer>
    </div>
  );
}
