import * as React from "react";

interface ProgressBarProps {
  value: number;
  max?: number;
  label: string;
  tone?: "accent" | "success" | "neutral";
}

const FILL_MAP = {
  accent: "bg-[var(--accent-primary)]",
  success: "bg-[var(--success-cta)]",
  neutral: "bg-[var(--text-secondary)]",
} as const;

/** Accessible flat progress bar using clean dark track and crisp fill. */
export function ProgressBar({
  value,
  max = 100,
  label,
  tone = "accent",
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.min(Math.max((value / safeMax) * 100, 0), 100);

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={Math.round(value * 10) / 10}
      className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden"
    >
      <div
        className={["h-full rounded-full club-transition", FILL_MAP[tone]].join(" ")}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
