import { requireActiveMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMemberVolunteeringStatsMap } from "@/lib/data/club-queries";
import { ProfileEditorClient } from "@/components/profile/ProfileEditorClient";

export const dynamic = "force-dynamic";

export default async function MyProfilePage() {
  const member = await requireActiveMember();
  const supabase = await createSupabaseServerClient();
  const volunteeringMap = await getMemberVolunteeringStatsMap(supabase, [
    member.id,
  ]);
  const volunteering = volunteeringMap.get(member.id) ?? null;

  return (
    <ProfileEditorClient initialMember={member} volunteering={volunteering} />
  );
}
