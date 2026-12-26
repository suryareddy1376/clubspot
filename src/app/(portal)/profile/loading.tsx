import { TabSkeleton } from "@/components/ui/TabSkeleton";

export default function ProfileLoading() {
  return <TabSkeleton stages={["Loading profile..."]} />;
}
