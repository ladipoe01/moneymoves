"use client";

import { useEffect, useRef, useState } from "react";
import { EASE_IN_OUT_CSS } from "@/lib/motion";

/** Slow count-up for the big editorial numbers (1.6s, same ease curve). */
export function CountUp({
  value,
  format,
  durationMs = 1600,
}: {
  value: number;
  format: (n: number) => string;
  durationMs?: number;
}) {
  const [display, setDisplay] = useState(0);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      // easeInOutCubic approximation of the shared curve
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      setDisplay(value * eased);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, durationMs]);

  return <span style={{ transitionTimingFunction: EASE_IN_OUT_CSS }}>{format(display)}</span>;
}
