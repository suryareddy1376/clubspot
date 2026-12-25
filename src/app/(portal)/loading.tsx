import { SkeletonBlock } from "@/components/ui/Skeleton";

export default function PortalLoading() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="space-y-2 pb-6 border-b border-[var(--border-subtle)]">
        <SkeletonBlock className="h-3 w-24" />
        <SkeletonBlock className="h-8 w-56" />
        <SkeletonBlock className="h-4 w-80 max-w-full" />
      </div>

      <div className="stagger-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-24 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between"
          >
            <SkeletonBlock className="h-3 w-28" />
            <SkeletonBlock className="h-7 w-16" />
          </div>
        ))}
      </div>

      <div className="stagger-grid space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-20 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex items-center justify-between gap-4"
          >
            <div className="space-y-2 flex-1">
              <SkeletonBlock className="h-4 w-48 max-w-full" />
              <SkeletonBlock className="h-3 w-64 max-w-full" />
            </div>
            <SkeletonBlock className="h-10 w-28 rounded-xl shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}
