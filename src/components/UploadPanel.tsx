"use client";

import { useRef, useState } from "react";
import type { ColumnMap, ParseResult } from "@/lib/csv";
import { headersFromRows, parseStatementRows, splitCsv } from "@/lib/csv";
import { computeStats, yearsInTxns } from "@/lib/stats";
import type { BankStats, CurrencyCode, Txn } from "@/lib/types";
import { CURRENCIES } from "@/lib/types";

/**
 * Statement input. One way in: upload the file. It is read with
 * FileReader and parsed right here in the browser — CSV, Excel (.xlsx
 * / .xls) and PDF all go through the same in-browser parser. No
 * upload, no server, no /api endpoint — the statement never leaves
 * the phone.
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
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<{
    txns: Txn[];
    years: number[];
    year: number;
    notes: string[];
    rowCount: number;
  } | null>(null);
  const [mapStep, setMapStep] = useState<{ rows: string[][]; headers: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** Shared landing for every format once it is parsed into a result. */
  function handleResult(result: ParseResult, rowsForMap: string[][]) {
    setError(null);
    setMapStep(null);
    setReview(null); // a new file replaces whatever the last one showed
    if (result.refused) {
      // Read but not trusted (the PDF balance check failed): show the
      // guidance, never offer a manual map on numbers that don't add up.
      setError(result.notes[0] ?? "That file didn't add up. Try a CSV or Excel export instead.");
      return;
    }
    if (result.rows.length === 0 && !result.map) {
      if (rowsForMap.length === 0) {
        setError(
          result.notes[0] ??
            "We couldn't find any usable transactions in that file. Check it is a bank statement export and try again.",
        );
        return;
      }
      // Auto-detect failed: offer the manual column-map step.
      setMapStep({ rows: rowsForMap, headers: headersFromRows(rowsForMap) });
      return;
    }
    if (result.rows.length === 0) {
      setError(
        result.notes[0] ??
          "We couldn't find any usable transactions in that file. Check it is a bank statement export and try again.",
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

  function handleText(text: string) {
    setError(null);
    setMapStep(null);
    if (!text.trim()) {
      setError("That file looks empty. Try another export.");
      return;
    }
    const rows = splitCsv(text);
    handleResult(parseStatementRows(rows), rows);
  }

  async function handleSpreadsheet(data: ArrayBuffer) {
    const { workbookToRows } = await import("@/lib/xlsx");
    const rows = workbookToRows(data);
    handleResult(parseStatementRows(rows), rows);
  }

  async function handlePdf(data: ArrayBuffer) {
    const { parseStatementPdf } = await import("@/lib/pdf");
    const result = await parseStatementPdf(data);
    handleResult(result, result.tableRows ?? []);
  }

  function handleFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("That file is over 10 MB. Export a smaller date range and try again.");
      return;
    }
    const name = file.name.toLowerCase();
    const reader = new FileReader();
    if (name.endsWith(".pdf")) {
      reader.onload = () => handlePdf(reader.result as ArrayBuffer);
      reader.onerror = () => setError("We couldn't read that file. Try again with another file.");
      reader.readAsArrayBuffer(file);
      return;
    }
    if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
      reader.onload = () => handleSpreadsheet(reader.result as ArrayBuffer);
      reader.onerror = () => setError("We couldn't read that file. Try again with another file.");
      reader.readAsArrayBuffer(file);
      return;
    }
    reader.onload = () => handleText(String(reader.result ?? ""));
    reader.onerror = () => setError("We couldn't read that file. Try again with another file.");
    reader.readAsText(file);
  }

  function playReview() {
    if (!review) return;
    const stats = computeStats(review.txns, review.year, currency);
    onStoryReady({ stats, txns: review.txns, year: review.year, isSample: false });
  }

  return (
    <div className="w-full max-w-2xl">
      <div className="overflow-hidden rounded-3xl border-2 border-black bg-white shadow-[6px_6px_0_#0E8A52] dark:border-white dark:bg-[#0D1F16] dark:shadow-[6px_6px_0_#2FD07A]">
        <div className="p-5 md:p-6">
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
                CSV, Excel (.xlsx) or PDF from OPay, PalmPay, GTBank, Access, Zenith, any
                bank. PalmPay sends a PDF and OPay sends Excel, both work here. Or tap to
                choose a file.
              </span>
              <span className="mm-grad mt-3 rounded-full px-4 py-2 font-mono text-xs font-bold tracking-wider text-white uppercase">
                Choose file
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,.xlsx,.xls,.pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/pdf"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </div>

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
                const result = parseStatementRows(mapStep.rows, { manualMap: map, hasHeader });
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
                className="mm-grad mt-4 w-full rounded-full py-3 font-mono text-sm font-bold tracking-wider text-white uppercase transition active:scale-[0.98]"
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
    type: -1,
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
            ["type", "Type, Credit / Debit (if one amount column)"],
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
                type: sel.type,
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
