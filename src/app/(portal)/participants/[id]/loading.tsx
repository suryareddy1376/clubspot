import { TabSkeleton } from "@/components/ui/TabSkeleton";

export default function ParticipantDetailLoading() {
  return <TabSkeleton stages={["Loading participant record..."]} />;
}
