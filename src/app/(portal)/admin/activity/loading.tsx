import { TabSkeleton } from "@/components/ui/TabSkeleton";

export default function ActivityLoading() {
  return <TabSkeleton stages={["Loading activity log..."]} />;
}
