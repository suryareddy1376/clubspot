import { requireActiveSuperior } from "@/lib/auth/session";
import { getServerBackendContext } from "@/lib/aws/server";
import { listClubMembers } from "@/lib/data/club-queries";
import { isBackendConfigured } from "@/lib/env";
import { MembersAdminClient } from "@/components/admin/MembersAdminClient";

export const dynamic = "force-dynamic";

export default async function MembersAdminPage() {
  const currentMember = await requireActiveSuperior();
  const { client: supabase } = await getServerBackendContext();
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
      adminConfigured={isBackendConfigured()}
    />
  );
}
