"use client";

import * as React from "react";
import { SkeletonBlock } from "./Skeleton";

const DEFAULT_STAGES = [
  "Preparing layout…",
  "Fetching live records…",
  "Rendering workspace…",
];

/**
 * Labour-illusion skeleton: shows the actual wireframe shape of a tab or panel
 * alongside progressive status copy so waits feel transparent and shorter.
 */
export function TabSkeleton({
  stages = DEFAULT_STAGES,
}: {
  stages?: string[];
}) {
  const [stageIndex, setStageIndex] = React.useState(0);

  React.useEffect(() => {
    if (stages.length <= 1) return;
    const id = window.setInterval(() => {
      setStageIndex((i) => Math.min(stages.length - 1, i + 1));
    }, 320);
    return () => window.clearInterval(id);
  }, [stages.length]);

  return (
    <div
      className="space-y-4 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
      aria-busy="true"
      aria-label={stages[stageIndex] ?? "Loading"}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
        <div className="space-y-2 flex-1 min-w-0">
          <SkeletonBlock className="h-4 w-40 max-w-full" />
          <SkeletonBlock className="h-3 w-64 max-w-full" />
        </div>
        <span className="caption-5 font-mono text-[var(--text-muted)] sm:shrink-0 sm:text-right">
          {stages[stageIndex]}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <SkeletonBlock className="h-16 rounded-xl" />
        <SkeletonBlock className="h-16 rounded-xl" />
        <SkeletonBlock className="h-16 rounded-xl" />
      </div>
      <div className="space-y-2.5 pt-1">
        <SkeletonBlock className="h-12 rounded-xl" />
        <SkeletonBlock className="h-12 rounded-xl" />
        <SkeletonBlock className="h-12 rounded-xl" />
      </div>
    </div>
  );
}
