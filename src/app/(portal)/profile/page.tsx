import { requireActiveMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMemberAttendanceStatsMap } from "@/lib/data/club-queries";
import { ProfileEditorClient } from "@/components/profile/ProfileEditorClient";

export const dynamic = "force-dynamic";

export default async function MyProfilePage() {
  const member = await requireActiveMember();
  const supabase = await createSupabaseServerClient();
  const statsMap = await getMemberAttendanceStatsMap(supabase, [member.email]);
  const attendance = statsMap.get(member.email.trim().toLowerCase()) ?? null;

  return <ProfileEditorClient initialMember={member} attendance={attendance} />;
}
