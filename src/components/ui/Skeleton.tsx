import * as React from "react";

/** Base GPU-composited shimmer block for wireframe skeleton screens. */
export function SkeletonBlock({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={["skeleton-shimmer rounded-lg", className]
        .filter(Boolean)
        .join(" ")}
    />
  );
}

/** Structured table skeleton matching real list geometry with staggered shimmer. */
export function SkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div
      aria-label="Loading records"
      role="status"
      className="stagger-grid bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-4 pb-2 border-b border-[var(--border-subtle)]">
        <SkeletonBlock className="h-5 w-40" />
        <SkeletonBlock className="h-5 w-24" />
      </div>
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-4 py-2"
        >
          <div className="flex items-center gap-3 flex-1">
            <SkeletonBlock className="h-9 w-28" />
            <SkeletonBlock className="h-5 w-48 max-w-full" />
          </div>
          <SkeletonBlock className="h-9 w-24" />
        </div>
      ))}
    </div>
  );
}

/** Staggered KPI stat grid wireframe skeleton. */
export function SkeletonStatGrid({ cards = 4 }: { cards?: number }) {
  return (
    <div
      aria-label="Loading summary metrics"
      role="status"
      className="stagger-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    >
      {Array.from({ length: cards }).map((_, index) => (
        <div
          key={index}
          className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-6 space-y-3"
        >
          <SkeletonBlock className="h-4 w-24" />
          <SkeletonBlock className="h-8 w-20" />
          <SkeletonBlock className="h-3 w-32" />
        </div>
      ))}
    </div>
  );
}
