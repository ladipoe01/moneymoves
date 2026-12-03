"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { Landing } from "@/components/Landing";
import { StoryPlayer } from "@/components/StoryPlayer";
import type { SheetOption } from "@/components/UploadPanel";
import { computeStats } from "@/lib/stats";
import type { CurrencyCode } from "@/lib/types";

function Home() {
  const searchParams = useSearchParams();
  const [currency, setCurrency] = useState<CurrencyCode>("NGN");
  const [story, setStory] = useState<{
    sheets: SheetOption[];
    sheetIndex: number;
    year: number;
    isSample: boolean;
  } | null>(null);
  // Brief animated beat into the story on upload: the gradient wipes
  // away in under a second. Cool, not slow — no extra tap, no waiting.
  const [intro, setIntro] = useState(false);

  const shared = (() => {
    const score = searchParams.get("score");
    const grade = searchParams.get("grade");
    const persona = searchParams.get("persona");
    const year = searchParams.get("year");
    if (!score || !grade || !persona || !year) return null;
    return { score, grade, persona, year };
  })();

  const onStoryReady = useCallback(
    ({
      sheets,
      sheetIndex,
      year,
      isSample,
    }: {
      sheets: SheetOption[];
      sheetIndex: number;
      year: number;
      isSample: boolean;
    }) => {
      setStory({ sheets, sheetIndex, year, isSample });
      setIntro(true);
    },
    [],
  );

  // The intro wipe lasts 0.7s, then the overlay unmounts.
  useEffect(() => {
    if (!intro) return;
    const t = window.setTimeout(() => setIntro(false), 750);
    return () => window.clearTimeout(t);
  }, [intro]);

  // Stats are derived from the picked sheet + year + currency, so the
  // story view can switch any of the three and the story rebuilds.
  const review = story ? story.sheets[story.sheetIndex].review : null;
  const stats = useMemo(
    () => (review && story ? computeStats(review.txns, story.year, currency) : null),
    [review, story, currency],
  );

  if (story && stats && review) {
    return (
      <>
        <StoryPlayer
          key={`${story.sheetIndex}-${story.year}`}
          stats={stats}
          currency={currency}
          isSample={story.isSample}
          year={story.year}
          years={review.years}
          onYearChange={(y) => setStory((s) => (s ? { ...s, year: y } : s))}
          onCurrencyChange={setCurrency}
          sheets={story.sheets.map((s) => ({ name: s.name, summary: s.summary }))}
          sheetIndex={story.sheetIndex}
          onSheetChange={(i) =>
            setStory((s) =>
              s ? { ...s, sheetIndex: i, year: s.sheets[i].review.years[0] } : s,
            )
          }
          readInfo={review}
          onClose={() => setStory(null)}
        />
        {intro && (
          <motion.div
            data-testid="story-intro"
            aria-hidden
            className="mm-grad pointer-events-none fixed inset-0 z-[60] flex items-center justify-center"
            initial={{ clipPath: "inset(0% 0 0% 0)" }}
            animate={{ clipPath: "inset(0% 0 100% 0)" }}
            transition={{ duration: 0.7, ease: [0.65, 0, 0.35, 1] }}
          >
            <motion.p
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="font-display text-3xl font-black tracking-tight text-black/80"
            >
              MONEYMOVES
            </motion.p>
          </motion.div>
        )}
      </>
    );
  }

  return <Landing onStoryReady={onStoryReady} shared={shared} />;
}

export default function Page() {
  return (
    <Suspense>
      <Home />
    </Suspense>
  );
}
