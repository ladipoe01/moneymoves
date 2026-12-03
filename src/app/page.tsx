"use client";

import { Suspense, useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Landing } from "@/components/Landing";
import { StoryPlayer } from "@/components/StoryPlayer";
import type { BankStats, CurrencyCode, Txn } from "@/lib/types";

function Home() {
  const searchParams = useSearchParams();
  const [currency, setCurrency] = useState<CurrencyCode>("NGN");
  const [story, setStory] = useState<{
    stats: BankStats;
    txns: Txn[] | null;
    year: number;
    isSample: boolean;
  } | null>(null);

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
      stats,
      txns,
      year,
      isSample,
    }: {
      stats: BankStats;
      txns: Txn[] | null;
      year: number;
      isSample: boolean;
    }) => {
      setStory({ stats, txns, year, isSample });
    },
    [],
  );

  if (story) {
    return (
      <StoryPlayer
        stats={story.stats}
        currency={currency}
        isSample={story.isSample}
        onClose={() => setStory(null)}
      />
    );
  }

  return (
    <Landing
      currency={currency}
      onCurrencyChange={setCurrency}
      onStoryReady={onStoryReady}
      shared={shared}
    />
  );
}

export default function Page() {
  return (
    <Suspense>
      <Home />
    </Suspense>
  );
}
