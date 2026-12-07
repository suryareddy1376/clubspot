import { SkeletonStatGrid, SkeletonTable } from "@/components/ui/Skeleton";

export default function EventDetailLoading() {
  return (
    <div className="space-y-6">
      <SkeletonStatGrid cards={3} />
      <SkeletonTable rows={8} />
    </div>
  );
}
