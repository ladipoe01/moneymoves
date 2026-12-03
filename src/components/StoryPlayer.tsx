"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { toPng } from "html-to-image";
import type { BankStats, CurrencyCode } from "@/lib/types";
import { formatMoney } from "@/lib/types";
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
  onClose,
}: {
  stats: BankStats;
  currency: CurrencyCode;
  isSample: boolean;
  onClose: () => void;
}) {
  const slides = useMemo(() => buildSlides(stats), [stats]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(() => loadMuted());
  const [copied, setCopied] = useState(false);
  const [posterState, setPosterState] = useState<"idle" | "working" | "done" | "error">("idle");
  const posterRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SoundtrackEngine | null>(null);
  const slide = slides[index];
  const isLast = index === slides.length - 1;

  const goTo = useCallback(
    (next: number) => {
      setIndex(Math.max(0, Math.min(slides.length - 1, next)));
    },
    [slides.length],
  );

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
    const resumeOnGesture = () => engine.resume();
    document.addEventListener("pointerdown", resumeOnGesture);
    document.addEventListener("keydown", resumeOnGesture);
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
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("pointerdown", resumeOnGesture);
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
      if (!next) engineRef.current?.resume();
      return next;
    });
  }, []);

  /* Auto-advance, paused while held. */
  useEffect(() => {
    if (paused || isLast) return;
    const t = setTimeout(() => goTo(index + 1), SLIDE_MS);
    return () => clearTimeout(t);
  }, [index, paused, isLast, goTo]);

  /* Keyboard navigation. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(index + 1);
      if (e.key === "ArrowLeft") goTo(index - 1);
      if (e.key === "Escape") onClose();
      if (e.key === " ") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, goTo, onClose]);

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
      {/* Top bar: progress, sample badge, sound, theme, close */}
      <div className="relative z-20 flex items-center gap-2 px-3 pt-3 md:px-5">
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
                      animationPlayState: paused ? "paused" : "running",
                    }}
                  />
                )}
              </div>
            </button>
          ))}
        </div>
        <button
          onClick={toggleMute}
          aria-label={muted ? "Unmute soundtrack" : "Mute soundtrack"}
          title={muted ? "Unmute soundtrack" : "Mute soundtrack"}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-white/70 bg-white/10 transition hover:bg-white/20 active:scale-90"
        >
          {muted ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M11 5 6 9H3v6h3l5 4V5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="m16 9 5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M11 5 6 9H3v6h3l5 4V5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          )}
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

      {/* Slide frame */}
      <div className="relative mx-auto flex w-full max-w-3xl flex-1 items-center justify-center px-3 py-3 md:px-5">
        <div
          className="grain relative h-full max-h-[720px] w-full overflow-hidden rounded-3xl text-white shadow-2xl transition-colors duration-1000"
          style={{
            backgroundColor: slide.accent,
            transitionTimingFunction: EASE_IN_OUT_CSS,
          }}
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => setPaused(false)}
          onPointerLeave={() => setPaused(false)}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={slide.id}
              className="h-full"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: BG_FADE_MS / 1000, ease: EASE_IN_OUT }}
            >
              {slide.render(stats, currency, isSample)}
            </motion.div>
          </AnimatePresence>

          {/* Tap zones */}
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
        </div>
      </div>

      {/* Bottom bar */}
      <div className="relative z-20 flex items-center justify-between gap-3 px-4 pb-4 md:px-6">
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
            Tap sides to move · hold to pause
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
