import { requireActiveSuperior } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listClubMembers } from "@/lib/data/club-queries";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { MembersAdminClient } from "@/components/admin/MembersAdminClient";

export const dynamic = "force-dynamic";

export default async function MembersAdminPage() {
  const currentMember = await requireActiveSuperior();
  const supabase = await createSupabaseServerClient();
  const members = await listClubMembers(
    supabase,
    true,
    currentMember.role,
    currentMember.id
  );

  return (
    <MembersAdminClient
      initialMembers={members}
      currentMemberId={currentMember.id}
      adminConfigured={isSupabaseAdminConfigured()}
    />
  );
}
