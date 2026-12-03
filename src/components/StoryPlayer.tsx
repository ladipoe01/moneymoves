"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { toPng } from "html-to-image";
import type { BankStats, CurrencyCode } from "@/lib/types";
import { formatMoney } from "@/lib/types";
import type { Review } from "./UploadPanel";
import { buildSlides } from "./slides";
import { ShareCard } from "./ShareCard";
import { ThemeToggle } from "@/lib/theme-mode";
import { EASE_IN_OUT, EASE_IN_OUT_CSS, BG_FADE_MS, SLIDE_MS } from "@/lib/motion";
import {
  SoundtrackEngine,
  moodForPersona,
  loadMuted,
  saveMuted,
} from "@/lib/soundtrack";

/**
 * Full-screen story player. Auto-advances every 8s, tap left/right to move,
 * progress bars on top. Soundtrack starts here (and only here — the
 * AudioContext is created from the story-start gesture), stops on close or
 * when the tab is hidden, and the mute choice is remembered.
 */
export function StoryPlayer({
  stats,
  currency,
  isSample,
  year,
  years,
  onYearChange,
  onCurrencyChange,
  sheets,
  sheetIndex,
  onSheetChange,
  readInfo,
  onClose,
}: {
  stats: BankStats;
  currency: CurrencyCode;
  isSample: boolean;
  /** The year this story is about, and the years in the picked account. */
  year: number;
  years: number[];
  onYearChange: (y: number) => void;
  onCurrencyChange: (c: CurrencyCode) => void;
  /** Accounts in the uploaded file (one entry for a single-sheet file). */
  sheets: { name: string; summary: string }[];
  sheetIndex: number;
  onSheetChange: (i: number) => void;
  /** How the file was read: totals, set-aside detail, column notes. */
  readInfo: Review | null;
  onClose: () => void;
}) {
  const slides = useMemo(() => buildSlides(stats), [stats]);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const touchStartY = useRef<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(() => loadMuted());
  const [copied, setCopied] = useState(false);
  const [readOpen, setReadOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [audioSuspended, setAudioSuspended] = useState(false);
  const [posterState, setPosterState] = useState<"idle" | "working" | "done" | "error">("idle");
  const posterRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SoundtrackEngine | null>(null);
  const slide = slides[index];
  const isLast = index === slides.length - 1;

  const goTo = useCallback(
    (next: number) => {
      // A slide change closes any open detail (the detail lives in its slide).
      setDetailOpen(false);
      setDirection(next >= index ? 1 : -1);
      setIndex(Math.max(0, Math.min(slides.length - 1, next)));
    },
    [slides.length, index],
  );

  /* Is the soundtrack actually audible? On iOS the context can sit
   * suspended even after the story starts (gesture chain broken by the
   * file picker). When it is suspended and not muted, the story shows a
   * "Tap for sound" pill instead of playing silent. */
  const checkAudio = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    // resume() is async: give it a beat before reading state.
    window.setTimeout(() => {
      setAudioSuspended(engine.state() === "suspended" && !engine.isMuted());
    }, 300);
  }, []);

  /* Soundtrack: start on mount (the story only opens from a user click),
   * stop on unmount, pause when the tab is hidden. */
  useEffect(() => {
    const engine = new SoundtrackEngine();
    engineRef.current = engine;
    const mood = moodForPersona(stats.grade.persona.name);
    engine.start(mood, loadMuted());
    engine.resume();
    // Autoplay policy can leave the context suspended when it was created
    // outside the opening gesture: resume on the next real interaction.
    // (The upload tap already unlocked audio, so this is the fallback.)
    const resumeOnGesture = () => {
      engine.resume();
      checkAudio();
    };
    document.addEventListener("pointerdown", resumeOnGesture);
    document.addEventListener("touchstart", resumeOnGesture);
    document.addEventListener("keydown", resumeOnGesture);
    // If the context is still suspended shortly after start, say so
    // plainly instead of playing silent.
    const suspendTimer = window.setTimeout(checkAudio, 600);
    // And keep watching: iOS can suspend the context mid-story too
    // (a call, Siri, the silent switch). A cheap 1s poll means the
    // pill appears on its own when sound goes quiet.
    const audioTimer = window.setInterval(checkAudio, 1000);
    // Debug hook for automated checks: which mood is playing.
    (window as unknown as { __mmMood?: string }).__mmMood = mood;
    (window as unknown as { __mmPersona?: string }).__mmPersona =
      stats.grade.persona.name;
    (window as unknown as { __mmEngine?: SoundtrackEngine }).__mmEngine = engine;
    const onVisibility = () => {
      if (document.hidden) engine.setMuted(true);
      else engine.setMuted(loadMuted());
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(suspendTimer);
      window.clearInterval(audioTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("pointerdown", resumeOnGesture);
      document.removeEventListener("touchstart", resumeOnGesture);
      document.removeEventListener("keydown", resumeOnGesture);
      engine.stop();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Intensity follows the slide: peaks on the biggest-spend slide. */
  useEffect(() => {
    engineRef.current?.setIntensity(slide.intensity);
  }, [slide]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      saveMuted(next);
      engineRef.current?.setMuted(next);
      if (!next) {
        engineRef.current?.resume();
        checkAudio();
      } else {
        setAudioSuspended(false);
      }
      return next;
    });
  }, [checkAudio]);

  /* Auto-advance, paused while held or while a recipient detail is open. */
  useEffect(() => {
    if (paused || detailOpen || isLast) return;
    const t = setTimeout(() => goTo(index + 1), SLIDE_MS);
    return () => clearTimeout(t);
  }, [index, paused, detailOpen, isLast, goTo]);

  /* Keyboard navigation. Escape closes an open detail first, then the story. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(index + 1);
      if (e.key === "ArrowLeft") goTo(index - 1);
      if (e.key === "Escape") {
        if (detailOpen) setDetailOpen(false);
        else onClose();
      }
      if (e.key === " ") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, detailOpen, goTo, onClose]);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    const params = new URLSearchParams({
      score: String(stats.grade.score),
      grade: stats.grade.letter,
      persona: stats.grade.persona.name,
      year: String(stats.year),
      in: String(Math.round(stats.totalIn)),
      out: String(Math.round(stats.totalOut)),
    });
    return `${window.location.origin}/?${params.toString()}`;
  }, [stats]);

  const copyShareLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }, [shareUrl]);

  const downloadPoster = useCallback(async () => {
    const node = posterRef.current;
    if (!node) return;
    setPosterState("working");
    try {
      const dataUrl = await toPng(node, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `moneymoves-${stats.year}-score.png`;
      a.click();
      setPosterState("done");
      setTimeout(() => setPosterState("idle"), 2500);
    } catch {
      setPosterState("error");
      setTimeout(() => setPosterState("idle"), 2500);
    }
  }, [stats.year]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#07130D] text-white">
      {/* Top bar: progress, sample badge, sound, theme, close.
          shrink-0: this row must never collapse. (A tall slide once
          squeezed the controls row below to its padding, clipping the
          Tap for sound pill over the progress dots.) */}
      <div className="relative z-20 flex shrink-0 items-center gap-2 px-3 pt-3 md:px-5">
        <div className="flex flex-1 gap-1.5">
          {slides.map((s, i) => (
            <button
              key={s.id}
              onClick={() => goTo(i)}
              aria-label={`Go to slide ${i + 1}`}
              className="group h-6 flex-1"
            >
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/30">
                {i < index && <div className="h-full w-full bg-white" />}
                {i === index && (
                  <div
                    className="mm-progress-fill h-full bg-white"
                    style={{
                      animationDuration: `${SLIDE_MS}ms`,
                      animationPlayState: paused || detailOpen ? "paused" : "running",
                    }}
                  />
                )}
              </div>
            </button>
          ))}
        </div>
        {/* Sound state, plainly: a pill that says what it is, not a
            tiny icon. A persisted mute is obvious the moment the story
            opens. */}
        <button
          onClick={toggleMute}
          aria-label={muted ? "Unmute soundtrack" : "Mute soundtrack"}
          title={muted ? "Unmute soundtrack" : "Mute soundtrack"}
          className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full border-2 px-3 font-mono text-[11px] font-bold tracking-wider whitespace-nowrap uppercase transition active:scale-95 ${
            muted
              ? "border-white/40 bg-white/10 text-white/70"
              : "border-[#A3E635] bg-[#A3E635] text-black"
          }`}
        >
          {muted ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M11 5 6 9H3v6h3l5 4V5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="m16 9 5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M11 5 6 9H3v6h3l5 4V5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          )}
          {muted ? "Sound off" : "Sound on"}
        </button>
        <ThemeToggle className="border-white/70 bg-white/10 text-white hover:bg-white/20 dark:border-white/70 dark:bg-white/10" />
        <button
          onClick={onClose}
          aria-label="Close story"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-white/70 bg-white/10 text-lg font-bold transition hover:bg-white/20 active:scale-90"
        >
          ×
        </button>
      </div>

      {/* Story controls: account switcher, year, currency — small, in the
          story view itself, so the upload never stops at a review screen.
          shrink-0 for the same reason as the top bar: an overflow-x-auto
          row has an automatic minimum size of zero, so without it a tall
          slide squeezes this row flat. */}
      <div className="relative z-20 flex shrink-0 items-center gap-2 overflow-x-auto px-3 pt-2 md:px-5">
        {/* The context is suspended and the story would play silent:
            one visible tap resumes it (a real gesture). */}
        {audioSuspended && (
          <button
            type="button"
            onClick={() => {
              engineRef.current?.resume();
              checkAudio();
            }}
            className="mm-grad-btn h-8 shrink-0 animate-pulse rounded-full px-3 font-mono text-[11px] font-bold tracking-wider whitespace-nowrap text-white uppercase transition active:scale-95"
          >
            Tap for sound
          </button>
        )}
        {sheets.length > 1 &&
          sheets.map((s, i) => (
            <button
              key={s.name}
              type="button"
              onClick={() => onSheetChange(i)}
              title={s.name}
              className={`h-8 shrink-0 rounded-full border px-3 font-mono text-[11px] font-bold tracking-wider whitespace-nowrap uppercase transition active:scale-95 ${
                i === sheetIndex
                  ? "border-white bg-white text-black"
                  : "border-white/40 bg-white/10 text-white/80 hover:bg-white/20"
              }`}
            >
              {s.name.replace(/ Account Transactions$/i, "")}
            </button>
          ))}
        {years.length > 1 && (
          <select
            value={year}
            onChange={(e) => onYearChange(parseInt(e.target.value))}
            aria-label="Story year"
            className="h-8 shrink-0 cursor-pointer rounded-full border border-white/40 bg-white/10 px-2 font-mono text-[11px] font-bold tracking-wider text-white uppercase outline-none [&>option]:text-black"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Slide frame. min-h-0 lets this flex child shrink below its
          content's height instead of pushing the bottom bar off-screen
          on a tall slide; the Top 10 list scrolls inside the slide. */}
      <div className="relative mx-auto flex min-h-0 w-full max-w-3xl flex-1 items-center justify-center px-3 py-3 md:px-5">
        <div
          className="grain relative h-full max-h-[720px] w-full overflow-hidden rounded-3xl text-white shadow-2xl transition-colors duration-1000"
          style={{
            backgroundColor: slide.accent,
            transitionTimingFunction: EASE_IN_OUT_CSS,
          }}
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => setPaused(false)}
          onPointerLeave={() => setPaused(false)}
          onTouchStart={(e) => { touchStartY.current = e.touches[0]?.clientY ?? null; }}
          onTouchEnd={(e) => {
            const start = touchStartY.current;
            const end = e.changedTouches[0]?.clientY;
            touchStartY.current = null;
            if (start === null || end === undefined) return;
            const delta = end - start;
            if (delta < -55) goTo(index + 1);
            else if (delta > 55) goTo(index - 1);
          }}
        >
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={slide.id}
              custom={direction}
              className="h-full"
              initial="enter"
              animate="center"
              exit="exit"
              variants={{
                enter: (d: number) => ({ y: d > 0 ? "100%" : "-100%", opacity: 0.7 }),
                center: { y: 0, opacity: 1 },
                exit: (d: number) => ({ y: d > 0 ? "-35%" : "35%", opacity: 0 }),
              }}
              transition={{ duration: 0.62, ease: EASE_IN_OUT }}
            >
              {slide.render(stats, currency, isSample, {
                onDetailOpen: setDetailOpen,
              })}
            </motion.div>
          </AnimatePresence>
          <motion.div
            aria-hidden
            className="pointer-events-none absolute top-16 right-7 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/55 bg-white/15 font-display text-lg font-black text-white/85 shadow-lg backdrop-blur-sm"
            animate={{ x: [0, -24, -10, 18, 0], y: [0, 90, 210, 330, 0], rotate: [0, 90, 180, 270, 360] }}
            transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          >
            ₦
          </motion.div>

          {/* Tap zones. Hidden while a recipient detail is open, so the
              detail's back button (and the whole detail) owns every tap. */}
          {!detailOpen && (
            <>
              <button
                aria-label="Previous slide"
                onClick={() => goTo(index - 1)}
                className="absolute top-0 left-0 h-full w-1/4 cursor-w-resize"
              />
              <button
                aria-label="Next slide"
                onClick={() => goTo(index + 1)}
                className="absolute top-0 right-0 h-full w-1/4 cursor-e-resize"
              />
            </>
          )}
        </div>
      </div>

      {/* How we read your file: the old review detail, collapsed by
          default on the last slide. Never a blocking screen. */}
      {isLast && readInfo && (
        <div className="relative z-20 px-4 pb-1 md:px-6">
          <button
            type="button"
            onClick={() => setReadOpen((o) => !o)}
            aria-expanded={readOpen}
            className="font-mono text-[11px] font-bold tracking-widest text-white/60 uppercase transition hover:text-white"
          >
            How we read your file {readOpen ? "▾" : "▸"}
          </button>
          {readOpen && (
            <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-white/20 bg-white/5 p-3 text-xs leading-relaxed text-white/75">
              <p>
                Found {readInfo.rowCount.toLocaleString()} transactions ·{" "}
                {formatMoney(readInfo.totalIn, currency)} in ·{" "}
                {formatMoney(readInfo.totalOut, currency)} out · net{" "}
                {formatMoney(readInfo.net, currency)}
              </p>
              {readInfo.internal && readInfo.internal.count > 0 && (
                <p className="mt-1">
                  {readInfo.internal.count.toLocaleString()} internal transfers set aside (
                  {formatMoney(readInfo.internal.in, currency)} in ·{" "}
                  {formatMoney(readInfo.internal.out, currency)} out) — money moving between
                  your own accounts, not income or spending.
                  {readInfo.internal.reasons && readInfo.internal.reasons.length > 0 && (
                    <>
                      {" "}
                      {readInfo.internal.reasons
                        .map(
                          (r) =>
                            `${r.label}: ${r.count.toLocaleString()} (${formatMoney(r.in, currency)} in · ${formatMoney(r.out, currency)} out)`,
                        )
                        .join(" · ")}
                      .
                    </>
                  )}
                </p>
              )}
              {readInfo.notes.map((n) => (
                <p key={n} className="mt-1">
                  {n}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom bar */}
      <div className="relative z-20 flex shrink-0 items-center justify-between gap-3 px-4 pb-4 md:px-6">
        <p className="font-mono text-[11px] font-bold tracking-widest uppercase text-white/60">
          {index + 1} / {slides.length} · {stats.grade.persona.name}
          {isSample ? " · Sample data" : ""}
        </p>
        {isLast ? (
          <div className="flex gap-2">
            <button
              onClick={copyShareLink}
              className="rounded-full bg-white px-4 py-2 font-mono text-xs font-bold tracking-wider text-black uppercase transition active:scale-95"
            >
              {copied ? "Link copied" : "Copy share link"}
            </button>
            <button
              onClick={downloadPoster}
              className="rounded-full bg-[#A3E635] px-4 py-2 font-mono text-xs font-bold tracking-wider text-black uppercase transition active:scale-95"
            >
              {posterState === "working"
                ? "Making poster…"
                : posterState === "done"
                  ? "Poster saved"
                  : posterState === "error"
                    ? "Try again"
                    : "Download poster"}
            </button>
          </div>
        ) : (
          <p className="font-mono text-[11px] font-bold tracking-widest uppercase text-white/60">
            Swipe up to move · hold to pause
          </p>
        )}
      </div>

      {/* Hidden poster node for PNG export (rendered off-screen, same card). */}
      <div className="pointer-events-none absolute -left-[9999px] top-0" aria-hidden>
        <ShareCard ref={posterRef} stats={stats} currency={currency} isSample={isSample} />
      </div>

      <p className="sr-only">
        {formatMoney(stats.totalIn, currency)} in, {formatMoney(stats.totalOut, currency)} out in{" "}
        {stats.year}.
      </p>
    </div>
  );
}
