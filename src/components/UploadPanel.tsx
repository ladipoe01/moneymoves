"use client";

import { useRef, useState } from "react";
import type { ColumnMap } from "@/lib/csv";
import { parseStatementCsv, csvHeaders } from "@/lib/csv";
import { computeStats, computeStatsFromMonthly, yearsInTxns } from "@/lib/stats";
import type { BankStats, CurrencyCode, Txn } from "@/lib/types";
import { CURRENCIES, MONTH_SHORT } from "@/lib/types";
import { SAMPLE_CSV } from "@/lib/sample";

/**
 * Statement input. Three ways in, one promise: the file is read with
 * FileReader and parsed right here in the browser. No upload, no server,
 * no /api endpoint — the statement never leaves the phone.
 */
export function UploadPanel({
  currency,
  onCurrencyChange,
  onStoryReady,
}: {
  currency: CurrencyCode;
  onCurrencyChange: (c: CurrencyCode) => void;
  onStoryReady: (args: { stats: BankStats; txns: Txn[] | null; year: number; isSample: boolean }) => void;
}) {
  const [tab, setTab] = useState<"upload" | "paste" | "monthly">("upload");
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<{
    txns: Txn[];
    years: number[];
    year: number;
    notes: string[];
    rowCount: number;
  } | null>(null);
  const [mapStep, setMapStep] = useState<{ text: string; headers: string[] } | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [monthly, setMonthly] = useState<{ in: string; out: string }[]>(
    Array.from({ length: 12 }, () => ({ in: "", out: "" })),
  );
  const [monthlyYear, setMonthlyYear] = useState(2026);
  const fileRef = useRef<HTMLInputElement>(null);

  function handleText(text: string) {
    setError(null);
    setMapStep(null);
    if (!text.trim()) {
      setError("That file looks empty. Try another export.");
      return;
    }
    const result = parseStatementCsv(text);
    if (result.rows.length === 0 && !result.map) {
      // Auto-detect failed: offer the manual column-map step.
      setMapStep({ text, headers: csvHeaders(text) });
      return;
    }
    if (result.rows.length === 0) {
      setError(
        "We couldn't find any usable transactions in that file. Check it is a bank statement export (CSV) and try again.",
      );
      return;
    }
    const txns: Txn[] = result.rows.map((r) => ({
      date: r.date,
      narration: r.narration,
      amount: r.amount,
      direction: r.amount >= 0 ? "in" : "out",
      hour: r.hour,
      category: "",
      merchant: null,
    }));
    const years = yearsInTxns(txns);
    setReview({ txns, years, year: years[0], notes: result.notes, rowCount: result.rows.length });
  }

  function handleFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("That file is over 10 MB. Export a smaller date range and try again.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => handleText(String(reader.result ?? ""));
    reader.onerror = () => setError("We couldn't read that file. Try again or paste the text instead.");
    reader.readAsText(file);
  }

  function playReview() {
    if (!review) return;
    const stats = computeStats(review.txns, review.year, currency);
    onStoryReady({ stats, txns: review.txns, year: review.year, isSample: false });
  }

  function playMonthly() {
    const rows = monthly.map((m, i) => ({
      month: i,
      in: parseFloat(m.in.replace(/,/g, "")) || 0,
      out: parseFloat(m.out.replace(/,/g, "")) || 0,
    }));
    if (rows.every((r) => r.in === 0 && r.out === 0)) {
      setError("Enter at least one month's money in or out.");
      return;
    }
    setError(null);
    const stats = computeStatsFromMonthly(rows, monthlyYear, currency);
    onStoryReady({ stats, txns: null, year: monthlyYear, isSample: false });
  }

  function playSample() {
    const result = parseStatementCsv(SAMPLE_CSV);
    const txns: Txn[] = result.rows.map((r) => ({
      date: r.date,
      narration: r.narration,
      amount: r.amount,
      direction: r.amount >= 0 ? "in" : "out",
      hour: r.hour,
      category: "",
      merchant: null,
    }));
    const stats = computeStats(txns, 2026, currency);
    onStoryReady({ stats, txns, year: 2026, isSample: true });
  }

  return (
    <div className="w-full max-w-2xl">
      <div className="overflow-hidden rounded-3xl border-2 border-black bg-white shadow-[6px_6px_0_#0E8A52] dark:border-white dark:bg-[#0D1F16] dark:shadow-[6px_6px_0_#2FD07A]">
        {/* Tabs */}
        <div className="flex border-b-2 border-black dark:border-white/20">
          {(
            [
              ["upload", "Upload CSV"],
              ["paste", "Paste CSV"],
              ["monthly", "Monthly totals"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                setTab(key);
                setError(null);
              }}
              className={`flex-1 px-3 py-3 font-mono text-xs font-bold tracking-wider uppercase transition ${
                tab === key
                  ? "bg-[#0E8A52] text-white"
                  : "text-[#122019] hover:bg-black/5 dark:text-white dark:hover:bg-white/10"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-5 md:p-6">
          {tab === "upload" && (
            <div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleFile(e.dataTransfer.files?.[0]);
                }}
                className={`flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-10 text-center transition ${
                  dragOver
                    ? "border-[#0E8A52] bg-[#0E8A52]/10"
                    : "border-black/40 hover:border-[#0E8A52] hover:bg-[#0E8A52]/5 dark:border-white/40"
                }`}
              >
                <span className="font-display text-2xl font-black">Drop your statement here</span>
                <span className="mt-2 text-sm text-black/60 dark:text-white/60">
                  CSV export from OPay, PalmPay, GTBank, Access, Zenith, any bank. Or tap to
                  choose a file.
                </span>
                <span className="mt-3 rounded-full bg-[#0E8A52] px-4 py-2 font-mono text-xs font-bold tracking-wider text-white uppercase">
                  Choose file
                </span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt,text/csv"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </div>
          )}

          {tab === "paste" && (
            <div>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={7}
                placeholder={"Date,Description,Debit,Credit\n05/01/2026,Salary, ,850000\n..."}
                className="w-full rounded-2xl border-2 border-black/30 bg-transparent p-3 font-mono text-sm outline-none focus:border-[#0E8A52] dark:border-white/30"
              />
              <button
                onClick={() => handleText(pasteText)}
                className="mt-3 w-full rounded-full bg-[#0E8A52] py-3 font-mono text-sm font-bold tracking-wider text-white uppercase transition active:scale-[0.98]"
              >
                Parse pasted statement
              </button>
            </div>
          )}

          {tab === "monthly" && (
            <div>
              <p className="text-sm text-black/70 dark:text-white/70">
                No statement handy? Enter each month's money in and out and we will build a
                shorter story from that. Detail slides (categories, merchants, late nights) stay
                locked until you upload a statement.
              </p>
              <div className="mt-4 flex items-center gap-3">
                <label className="font-mono text-xs font-bold tracking-wider uppercase">
                  Year
                </label>
                <input
                  type="number"
                  value={monthlyYear}
                  onChange={(e) => setMonthlyYear(parseInt(e.target.value) || 2026)}
                  className="w-24 rounded-lg border-2 border-black/30 bg-transparent px-2 py-1 font-mono text-sm outline-none focus:border-[#0E8A52] dark:border-white/30"
                />
              </div>
              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {monthly.map((m, i) => (
                  <div key={i} className="flex items-center gap-2 rounded-xl border border-black/15 p-2 dark:border-white/15">
                    <span className="w-8 font-mono text-xs font-bold">{MONTH_SHORT[i]}</span>
                    <input
                      inputMode="decimal"
                      placeholder="In"
                      value={m.in}
                      onChange={(e) => {
                        const next = [...monthly];
                        next[i] = { ...next[i], in: e.target.value };
                        setMonthly(next);
                      }}
                      className="w-full min-w-0 rounded-md border border-black/20 bg-transparent px-2 py-1 font-mono text-sm outline-none focus:border-[#0E8A52] dark:border-white/20"
                    />
                    <input
                      inputMode="decimal"
                      placeholder="Out"
                      value={m.out}
                      onChange={(e) => {
                        const next = [...monthly];
                        next[i] = { ...next[i], out: e.target.value };
                        setMonthly(next);
                      }}
                      className="w-full min-w-0 rounded-md border border-black/20 bg-transparent px-2 py-1 font-mono text-sm outline-none focus:border-[#0E8A52] dark:border-white/20"
                    />
                  </div>
                ))}
              </div>
              <button
                onClick={playMonthly}
                className="mt-4 w-full rounded-full bg-[#0E8A52] py-3 font-mono text-sm font-bold tracking-wider text-white uppercase transition active:scale-[0.98]"
              >
                Build my story from totals
              </button>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="mt-4 rounded-2xl border-2 border-red-600/60 bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
              {error}
            </div>
          )}

          {/* Manual column map */}
          {mapStep && (
            <ColumnMapStep
              headers={mapStep.headers}
              onDone={(map, hasHeader) => {
                const result = parseStatementCsv(mapStep.text, { manualMap: map, hasHeader });
                setMapStep(null);
                if (result.rows.length === 0) {
                  setError(
                    "Still no usable transactions with those columns. Double-check the date and amount columns and try again.",
                  );
                  return;
                }
                const txns: Txn[] = result.rows.map((r) => ({
                  date: r.date,
                  narration: r.narration,
                  amount: r.amount,
                  direction: r.amount >= 0 ? "in" : "out",
                  hour: r.hour,
                  category: "",
                  merchant: null,
                }));
                const years = yearsInTxns(txns);
                setReview({ txns, years, year: years[0], notes: result.notes, rowCount: result.rows.length });
              }}
              onCancel={() => setMapStep(null)}
            />
          )}

          {/* Review step */}
          {review && !mapStep && (
            <div className="mt-5 rounded-2xl bg-[#0E8A52]/10 p-4 dark:bg-[#2FD07A]/10">
              <p className="font-display text-xl font-black">
                Found {review.rowCount.toLocaleString()} transactions
              </p>
              {review.notes.map((n) => (
                <p key={n} className="mt-1 text-sm text-black/70 dark:text-white/70">
                  {n}
                </p>
              ))}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <label className="font-mono text-xs font-bold tracking-wider uppercase">
                  Year
                </label>
                <select
                  value={review.year}
                  onChange={(e) =>
                    setReview({ ...review, year: parseInt(e.target.value) })
                  }
                  className="rounded-lg border-2 border-black/30 bg-white px-2 py-1 font-mono text-sm text-black outline-none dark:border-white/30 dark:bg-[#0D1F16] dark:text-white"
                >
                  {review.years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <label className="font-mono text-xs font-bold tracking-wider uppercase">
                  Currency
                </label>
                <select
                  value={currency}
                  onChange={(e) => onCurrencyChange(e.target.value as CurrencyCode)}
                  className="rounded-lg border-2 border-black/30 bg-white px-2 py-1 font-mono text-sm text-black outline-none dark:border-white/30 dark:bg-[#0D1F16] dark:text-white"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={playReview}
                className="mt-4 w-full rounded-full bg-black py-3 font-mono text-sm font-bold tracking-wider text-white uppercase transition active:scale-[0.98] dark:bg-white dark:text-black"
              >
                Play my {review.year} story
              </button>
              <button
                onClick={() => setReview(null)}
                className="mt-2 w-full py-1 font-mono text-xs font-bold tracking-wider text-black/60 uppercase hover:text-black dark:text-white/60 dark:hover:text-white"
              >
                Start over
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sample demo, clearly labelled */}
      <button
        onClick={playSample}
        className="mt-4 w-full rounded-full border-2 border-black bg-white px-4 py-3 font-mono text-sm font-bold tracking-wider uppercase transition hover:bg-black hover:text-white active:scale-[0.98] dark:border-white dark:bg-transparent dark:hover:bg-white dark:hover:text-black"
      >
        See a sample story — Sample data, fictional numbers
      </button>
    </div>
  );
}

/** Manual column-map step, shown when auto-detect cannot work out the file. */
function ColumnMapStep({
  headers,
  onDone,
  onCancel,
}: {
  headers: string[];
  onDone: (map: ColumnMap, hasHeader: boolean) => void;
  onCancel: () => void;
}) {
  const [hasHeader, setHasHeader] = useState(true);
  const [sel, setSel] = useState<Record<string, number>>({
    date: -1,
    narration: -1,
    debit: -1,
    credit: -1,
    amount: -1,
  });

  const options = [
    { value: -1, label: "Ignore this column" },
    ...headers.map((h, i) => ({ value: i, label: h })),
  ];

  function pick(field: string, v: number) {
    setSel((s) => ({ ...s, [field]: v }));
  }

  const ready =
    sel.date !== -1 && (sel.amount !== -1 || (sel.debit !== -1 && sel.credit !== -1));

  return (
    <div className="mt-4 rounded-2xl border-2 border-[#C9A227] bg-[#C9A227]/10 p-4">
      <p className="font-display text-lg font-black">Tell us which column is which</p>
      <p className="mt-1 text-sm text-black/70 dark:text-white/70">
        Your file's columns didn't match the usual layouts. Pick them once and we will parse it.
      </p>
      <label className="mt-3 flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />
        First row is a header
      </label>
      <div className="mt-3 space-y-2">
        {(
          [
            ["date", "Date"],
            ["narration", "Description / narration"],
            ["debit", "Debit (money out)"],
            ["credit", "Credit (money in)"],
            ["amount", "Single amount column (if no debit/credit)"],
          ] as const
        ).map(([field, label]) => (
          <div key={field} className="flex items-center gap-2">
            <label className="w-52 shrink-0 text-sm font-medium">{label}</label>
            <select
              value={sel[field]}
              onChange={(e) => pick(field, parseInt(e.target.value))}
              className="w-full min-w-0 rounded-lg border-2 border-black/30 bg-white px-2 py-1 font-mono text-sm text-black outline-none dark:border-white/30 dark:bg-[#0D1F16] dark:text-white"
            >
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <button
          disabled={!ready}
          onClick={() =>
            onDone(
              {
                date: sel.date,
                narration: sel.narration,
                debit: sel.debit,
                credit: sel.credit,
                balance: -1,
                amount: sel.amount,
              },
              hasHeader,
            )
          }
          className="flex-1 rounded-full bg-[#0E8A52] py-2.5 font-mono text-xs font-bold tracking-wider text-white uppercase transition active:scale-[0.98] disabled:opacity-40"
        >
          Parse with these columns
        </button>
        <button
          onClick={onCancel}
          className="rounded-full border-2 border-black/30 px-4 py-2.5 font-mono text-xs font-bold tracking-wider uppercase dark:border-white/30"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
