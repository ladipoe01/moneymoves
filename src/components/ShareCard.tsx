"use client";

import { forwardRef } from "react";
import type { BankStats, CurrencyCode } from "@/lib/types";
import { formatMoney } from "@/lib/types";

/**
 * Share poster: the score card as a 1080x1350 PNG export. Rendered
 * off-screen for download, and used as the visual for the final slide's
 * share step. Cool gradient (teal -> cyan -> violet), Archivo 900,
 * MM monogram.
 */
export const ShareCard = forwardRef<
  HTMLDivElement,
  { stats: BankStats; currency: CurrencyCode; isSample: boolean }
>(function ShareCard({ stats, currency, isSample }, ref) {
  const g = stats.grade;
  return (
    <div
      ref={ref}
      style={{
        width: 540,
        height: 675,
        background: "linear-gradient(135deg, #0d9488 0%, #0e7490 45%, #6d28d9 100%)",
        color: "#fff",
        fontFamily: "Archivo, sans-serif",
        position: "relative",
        overflow: "hidden",
        padding: 36,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div
        style={{
          position: "absolute",
          right: -60,
          bottom: -40,
          fontSize: 340,
          fontWeight: 900,
          opacity: 0.08,
          lineHeight: 1,
        }}
      >
        {g.letter}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 13, letterSpacing: 3, fontWeight: 700 }}>
          MONEYMOVES · {stats.year}
        </span>
        {isSample && (
          <span
            style={{
              background: "#fff",
              color: "#000",
              borderRadius: 999,
              padding: "4px 10px",
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: 2,
            }}
          >
            SAMPLE DATA
          </span>
        )}
      </div>
      <div>
        <div style={{ fontSize: 120, fontWeight: 900, lineHeight: 0.9, letterSpacing: -4 }}>
          {g.score}
          <span style={{ fontSize: 40, letterSpacing: -1 }}>/100</span>
        </div>
        <div style={{ fontSize: 44, fontWeight: 900, marginTop: 8 }}>{g.persona.name}</div>
        <div style={{ fontSize: 18, opacity: 0.9, marginTop: 6, maxWidth: 420, lineHeight: 1.4 }}>
          {g.persona.tagline}
        </div>
      </div>
      <div style={{ display: "flex", gap: 24, fontFamily: "JetBrains Mono, monospace", fontSize: 14, fontWeight: 700 }}>
        <span>IN {formatMoney(stats.totalIn, currency)}</span>
        <span>OUT {formatMoney(stats.totalOut, currency)}</span>
        <span>GRADE {g.letter}</span>
      </div>
      <div style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 12, letterSpacing: 2, opacity: 0.75 }}>
        MONEYMOVES-ECRU.VERCEL.APP · © 2026 MONEY MOVES
      </div>
    </div>
  );
});
