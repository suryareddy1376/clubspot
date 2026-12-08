import { requireSuperAdmin } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listClubMembers } from "@/lib/data/club-queries";
import { ActivityLogClient } from "@/components/admin/ActivityLogClient";

export const dynamic = "force-dynamic";

export default async function ActivityLogPage() {
  const currentMember = await requireSuperAdmin();
  const supabase = await createSupabaseServerClient();
  const members = await listClubMembers(
    supabase,
    true,
    currentMember.role,
    currentMember.id
  );

  return <ActivityLogClient members={members} />;
}
