import * as React from "react";

export interface StatStripItem {
  label: string;
  value: React.ReactNode;
  tone?: "default" | "success" | "accent" | "warning";
  targetAttr?: string;
  celebrate?: boolean;
}

/**
 * Single compact horizontal stat strip replacing 3–4 tall boxed KPI cards on mobile.
 * Fits cleanly in ~52px height while remaining easy to scan at a glance.
 */
export function CompactStatStrip({
  items,
  ariaLabel = "Summary stats",
  className = "",
}: {
  items: StatStripItem[];
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <dl
      aria-label={ariaLabel}
      className={[
        "grid divide-x divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
        items.length === 4
          ? "grid-cols-4"
          : items.length === 2
            ? "grid-cols-2"
            : "grid-cols-3",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {items.map((item) => {
        const valColor =
          item.tone === "success"
            ? "text-[var(--success-text)]"
            : item.tone === "accent"
              ? "text-[var(--accent-text)]"
              : item.tone === "warning"
                ? "text-[var(--warning-text)]"
                : "text-[var(--text-primary)]";
        return (
          <div
            key={item.label}
            {...(item.targetAttr
              ? { "data-counter-target": item.targetAttr }
              : {})}
            className={[
              "px-2.5 sm:px-4 py-2 sm:py-2.5 min-w-0 flex flex-col items-center sm:items-start justify-center",
              item.celebrate ? "motion-celebrate rounded-xl" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <dt className="caption-5 text-[var(--text-muted)] truncate max-w-full">
              {item.label}
            </dt>
            <dd
              className={[
                "font-mono text-base sm:text-lg font-semibold tabular-nums leading-tight mt-0.5",
                valColor,
              ].join(" ")}
            >
              {item.value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
