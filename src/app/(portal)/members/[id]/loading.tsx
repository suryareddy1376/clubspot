import { TabSkeleton } from "@/components/ui/TabSkeleton";

export default function MemberDetailLoading() {
  return <TabSkeleton stages={["Loading member profile..."]} />;
}
