"use client";

import * as React from "react";

/**
 * Rolling numbers primitive: smoothly rolls changing numeric digits using
 * requestAnimationFrame with tabular numerals (zero CLS, instant SSR value).
 */
export function RollingNumber({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  durationMs = 360,
  className = "",
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  className?: string;
}) {
  const [display, setDisplay] = React.useState(value);
  const [popping, setPopping] = React.useState(false);
  const prevRef = React.useRef(value);
  const rafRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    const startVal = prevRef.current;
    const endVal = value;
    prevRef.current = value;

    if (startVal === endVal || !Number.isFinite(endVal)) {
      setDisplay(endVal);
      return;
    }

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDisplay(endVal);
      return;
    }

    setPopping(true);
    const popTimer = window.setTimeout(() => setPopping(false), 340);

    const startTime = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Cubic ease-out for crisp Doherty-compliant finish under 400ms
      const eased = 1 - Math.pow(1 - t, 3);
      const current = startVal + (endVal - startVal) * eased;
      setDisplay(t < 1 ? current : endVal);
      if (t < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      }
    };
    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      window.clearTimeout(popTimer);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [value, durationMs]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString();

  return (
    <span
      className={[
        "inline-block tabular-nums",
        popping ? "motion-pop" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
