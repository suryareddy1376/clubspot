import { requireSuperAdmin } from "@/lib/auth/session";
import { getServerBackendContext } from "@/lib/aws/server";
import { listClubMembers } from "@/lib/data/club-queries";
import { ActivityLogClient } from "@/components/admin/ActivityLogClient";

export const dynamic = "force-dynamic";

export default async function ActivityLogPage() {
  const currentMember = await requireSuperAdmin();
  const { client: supabase } = await getServerBackendContext();
  const members = await listClubMembers(
    supabase,
    true,
    currentMember.role,
    currentMember.id
  );

  return <ActivityLogClient members={members} />;
}
