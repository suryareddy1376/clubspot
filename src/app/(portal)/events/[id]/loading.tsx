import { SkeletonBlock, SkeletonStatGrid, SkeletonTable } from "@/components/ui/Skeleton";

export default function EventDetailLoading() {
  return (
    <div className="space-y-6" aria-hidden="true">
      {/* Header placeholder matching EventWorkspaceClient */}
      <div className="space-y-3 pb-4 border-b border-[var(--border-subtle)]">
        <SkeletonBlock className="h-4 w-28" />
        <div className="flex flex-wrap items-center gap-3">
          <SkeletonBlock className="h-8 w-64 max-w-full" />
          <SkeletonBlock className="h-6 w-20 rounded-full" />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <SkeletonBlock className="h-4 w-32" />
          <SkeletonBlock className="h-4 w-36" />
        </div>
      </div>

      {/* Tab strip placeholder */}
      <div className="flex items-center gap-5 border-b border-[var(--border-subtle)] pb-2.5 overflow-hidden">
        <SkeletonBlock className="h-5 w-24 shrink-0" />
        <SkeletonBlock className="h-5 w-16 shrink-0" />
        <SkeletonBlock className="h-5 w-20 shrink-0" />
        <SkeletonBlock className="h-5 w-24 shrink-0" />
        <SkeletonBlock className="h-5 w-16 shrink-0" />
      </div>

      <SkeletonStatGrid cards={3} />
      <SkeletonTable rows={8} />
    </div>
  );
}
