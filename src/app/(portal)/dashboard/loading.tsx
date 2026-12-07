import { SkeletonStatGrid, SkeletonTable } from "@/components/ui/Skeleton";

export default function DashboardLoading() {
  return (
    <div className="space-y-6">
      <SkeletonStatGrid cards={4} />
      <SkeletonTable rows={6} />
    </div>
  );
}
