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
          {/* MM monogram, money in motion — vivid gradient tile, dark ink strokes */}
          <svg width="36" height="36" viewBox="0 0 64 64" role="img" aria-label="MoneyMoves logo">
            <defs>
              <linearGradient id="mm-logo-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#A3E635" />
                <stop offset="0.45" stopColor="#22D3EE" />
                <stop offset="0.75" stopColor="#0D9488" />
                <stop offset="1" stopColor="#8B5CF6" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="14" fill="url(#mm-logo-grad)" />
            <path d="M20 46 V24 L32 36 L44 24 V46" fill="none" stroke="#052E22" strokeOpacity="0.45" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" transform="translate(4 -2)" />
            <path d="M14 46 V20 L28 34 L42 20 V46" fill="none" stroke="#052E22" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" transform="translate(2 2)" />
          </svg>
          <span className="font-display text-xl font-black tracking-tight">MONEYMOVES</span>
        </div>
        <ThemeToggle />
      </header>

      {shared && (
        <div className="mb-6 rounded-3xl border-2 border-[#0D9488] bg-[#0D9488]/10 p-5 dark:bg-[#22D3EE]/10">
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
          Upload your bank statement, CSV, Excel or PDF, and get a 13-slide story of your
          year: what came in, what went out, your biggest spend, your late nights, your
          Bank Score and your persona.
        </p>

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
          className="underline underline-offset-4 hover:text-[#047857] dark:hover:text-[#22D3EE]"
        >
          github.com/ladipoe01/moneymoves
        </a>
      </footer>
    </div>
  );
}
