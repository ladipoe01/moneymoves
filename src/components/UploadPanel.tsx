"use client";

import { useRef, useState } from "react";
import type { ColumnMap, ParseResult } from "@/lib/csv";
import { headersFromRows, parseStatementRows, splitCsv } from "@/lib/csv";
import { splitInternal, type Preamble } from "@/lib/internal";
import { unlockAudio } from "@/lib/soundtrack";
import { yearsInTxns } from "@/lib/stats";
import type { Txn } from "@/lib/types";

/**
 * Statement input. One way in: upload the file. It is read with
 * FileReader and parsed right here in the browser — CSV, Excel (.xlsx
 * / .xls) and PDF all go through the same in-browser parser. A good
 * file goes straight to the story: no review screen, no extra tap.
 * The account choice (multi-sheet files), year and currency live in
 * the story view instead.
 */
export function UploadPanel({
  onStoryReady,
}: {
  onStoryReady: (args: {
    sheets: SheetOption[];
    sheetIndex: number;
    year: number;
    isSample: boolean;
  }) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapStep, setMapStep] = useState<{ rows: string[][]; headers: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** A parsed file goes straight to the story — latest year, largest sheet. */
  function playNow(options: SheetOption[], index: number) {
    const review = options[index].review;
    onStoryReady({ sheets: options, sheetIndex: index, year: review.years[0], isSample: false });
  }

  /** Shared landing for every format once it is parsed into a result. */
  function handleResult(result: ParseResult, rowsForMap: string[][]) {
    setError(null);
    setMapStep(null);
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
    const review = buildReview(result);
    if (review.txns.length === 0) {
      setError(
        "Every row in this file looks like a transfer between your own accounts — there is no spending story here. Try the other sheet, if your file has one.",
      );
      return;
    }
    playNow([{ name: "Your statement", summary: "", review }], 0);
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
    const { workbookToSheets } = await import("@/lib/xlsx");
    const sheets = workbookToSheets(data);
    // Parse every sheet; a sheet only counts if it has transactions.
    const options: SheetOption[] = [];
    for (const sheet of sheets) {
      const result = parseStatementRows(sheet.rows);
      if (result.rows.length === 0) continue;
      const review = buildReview(result);
      // A sheet whose every row is internal has no story of its own.
      if (review.txns.length === 0) continue;
      options.push({ name: sheet.name, review, summary: sheetSummary(result) });
    }
    if (options.length === 0) {
      // No sheet parsed: fall back to the manual-map offer on the
      // largest sheet, exactly as a single-sheet file would.
      const largest = sheets.sort((a, b) => b.rows.length - a.rows.length)[0];
      handleResult(
        largest ? parseStatementRows(largest.rows) : { rows: [], map: null, autoDetected: true, notes: ["That file looks empty."], skipped: 0 },
        largest?.rows ?? [],
      );
      return;
    }
    // Two or more transaction sheets (a wallet and a savings ledger, for
    // example): the story opens on the largest sheet, and the account
    // switcher in the story view flips to the other one.
    options.sort((a, b) => b.review.rawRowCount - a.review.rawRowCount);
    playNow(options, 0);
  }

  async function handlePdf(data: ArrayBuffer) {
    const { parseStatementPdf } = await import("@/lib/pdf");
    const result = await parseStatementPdf(data);
    const sections = result.sections ?? [];
    if (sections.length > 1) {
      // A PDF holding several accounts (a wallet and a savings ledger,
      // for example): parse each, offer each that has a story, largest
      // first — the same account switcher as a multi-sheet workbook.
      const options: SheetOption[] = [];
      for (const section of sections) {
        if (section.result.rows.length === 0) continue;
        const review = buildReview(section.result);
        if (review.txns.length === 0) continue;
        options.push({ name: section.name, review, summary: sheetSummary(section.result) });
      }
      if (options.length > 0) {
        options.sort((a, b) => b.review.rawRowCount - a.review.rawRowCount);
        playNow(options, 0);
        return;
      }
      // No section parsed: fall back to the manual-map offer on the
      // largest section, exactly as a single-section file would.
      const largest = [...sections].sort(
        (a, b) => (b.result.tableRows?.length ?? 0) - (a.result.tableRows?.length ?? 0),
      )[0];
      handleResult(largest ? largest.result : result, largest?.result.tableRows ?? []);
      return;
    }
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
      reader.onload = () => {
        void handlePdf(reader.result as ArrayBuffer).catch(() =>
          setError("We couldn't read this PDF. Try exporting it again or use CSV or Excel."),
        );
      };
      reader.onerror = () => setError("We couldn't read that file. Try again with another file.");
      reader.readAsArrayBuffer(file);
      return;
    }
    if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
      reader.onload = () => {
        void handleSpreadsheet(reader.result as ArrayBuffer).catch(() =>
          setError("We couldn't read this spreadsheet. Check the file and try again."),
        );
      };
      reader.onerror = () => setError("We couldn't read that file. Try again with another file.");
      reader.readAsArrayBuffer(file);
      return;
    }
    reader.onload = () => handleText(String(reader.result ?? ""));
    reader.onerror = () => setError("We couldn't read that file. Try again with another file.");
    reader.readAsText(file);
  }

  return (
    <div className="w-full max-w-2xl">
      <div className="overflow-hidden rounded-3xl border-2 border-black bg-white shadow-[6px_6px_0_#0D9488] dark:border-white dark:bg-[#0B1F1A] dark:shadow-[6px_6px_0_#22D3EE]">
        <div className="p-5 md:p-6">
          <div>
            <button
              type="button"
              onClick={() => {
                // Real user gesture: unlock audio NOW, before the file
                // picker breaks the gesture chain (iOS would otherwise
                // leave the story's soundtrack suspended and silent).
                unlockAudio();
                fileRef.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                unlockAudio();
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className={`flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-10 text-center transition ${
                dragOver
                  ? "border-[#0D9488] bg-[#0D9488]/10"
                  : "border-black/40 hover:border-[#0D9488] hover:bg-[#0D9488]/5 dark:border-white/40"
              }`}
            >
              <span className="font-display text-2xl font-black">Drop your statement</span>
              <span className="mt-2 text-sm text-black/60 dark:text-white/60">
                CSV, Excel or PDF · up to 10 MB
              </span>
              <span className="mm-grad-btn mt-3 rounded-full px-4 py-2 font-mono text-xs font-bold tracking-wider text-white uppercase">
                Choose file
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,.xlsx,.xls,.pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/pdf"
              className="hidden"
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.currentTarget.value = "";
              }}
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
                const review = buildReview(result);
                if (review.txns.length === 0) {
                  setError(
                    "Every row looks like a transfer between your own accounts — there is no spending story here.",
                  );
                  return;
                }
                playNow([{ name: "Your statement", summary: "", review }], 0);
              }}
              onCancel={() => setMapStep(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export interface Review {
  /** Real transactions only — the story is built from these. */
  txns: Txn[];
  years: number[];
  year: number;
  notes: string[];
  /** Real transaction count (after internal transfers are set aside). */
  rowCount: number;
  /** Rows parsed before the internal split. */
  rawRowCount: number;
  totalIn: number;
  totalOut: number;
  net: number;
  internal: {
    count: number;
    in: number;
    out: number;
    reasons?: { label: string; count: number; in: number; out: number }[];
  } | null;
}

export interface SheetOption {
  name: string;
  review: Review;
  summary: string;
}

/**
 * Turn a parse result into the review step: internal transfers are set
 * aside (counted separately, never counted as income or spending), and
 * the story is built from the real rows only.
 */
function buildReview(result: ParseResult): Review {
  const preamble: Preamble = result.preamble ?? {};
  const allTxns: Txn[] = result.rows.map((r) => ({
    date: r.date,
    narration: r.narration,
    amount: r.amount,
    direction: r.amount >= 0 ? "in" : "out",
    hour: r.hour,
    category: "",
    merchant: null,
  }));
  const split = splitInternal(allTxns, preamble, (t) => t.narration, (t) => t.amount);
  const txns = split.real;
  let totalIn = 0;
  let totalOut = 0;
  for (const t of txns) {
    if (t.amount >= 0) totalIn += t.amount;
    else totalOut += Math.abs(t.amount);
  }
  const notes = [...result.notes];
  // The file has a title block but no holder name in it, so
  // transfers to yourself may still be counted: say so, plainly.
  if ((result.headerRow ?? -1) > 0 && !preamble.holderName) {
    notes.push(
      "We couldn't find your name in this file, so transfers between your own accounts may still be counted — check the totals above.",
    );
  }
  const years = yearsInTxns(txns);
  return {
    txns,
    years,
    year: years[0],
    notes,
    rowCount: txns.length,
    rawRowCount: allTxns.length,
    totalIn,
    totalOut,
    net: totalIn - totalOut,
    internal:
      split.internalCount > 0
        ? {
            count: split.internalCount,
            in: split.internalIn,
            out: split.internalOut,
            reasons: split.reasons.map((r) => ({
              label: r.label,
              count: r.count,
              in: r.in,
              out: r.out,
            })),
          }
        : null,
  };
}

/**
 * One plain line saying what a sheet looks like: mostly the holder's own
 * savings moves, or everyday spending and transfers — plus how many
 * different descriptions it has.
 */
function sheetSummary(result: ParseResult): string {
  const distinct = new Set(result.rows.map((r) => r.narration.trim().toLowerCase())).size;
  const preamble: Preamble = result.preamble ?? {};
  const internal = splitInternal(result.rows, preamble, (r) => r.narration, (r) => r.amount);
  const internalShare = result.rows.length > 0 ? internal.internalCount / result.rows.length : 0;
  const kinds =
    internalShare > 0.5
      ? "Mostly moves between your own savings pockets"
      : "Everyday spending and transfers";
  return `${kinds} · ${distinct.toLocaleString()} different descriptions`;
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
    <div className="mt-4 rounded-2xl border-2 border-[#7C3AED] bg-[#7C3AED]/10 p-4">
      <p className="font-display text-lg font-black">Tell us which column is which</p>
      <p className="mt-1 text-sm text-black/70 dark:text-white/70">
        Your file&rsquo;s columns didn&rsquo;t match the usual layouts. Pick them once and we will parse it.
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
              className="w-full min-w-0 rounded-lg border-2 border-black/30 bg-white px-2 py-1 font-mono text-sm text-black outline-none dark:border-white/30 dark:bg-[#0B1F1A] dark:text-white"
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
          className="flex-1 rounded-full bg-[#047857] py-2.5 font-mono text-xs font-bold tracking-wider text-white uppercase transition active:scale-[0.98] disabled:opacity-40"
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
