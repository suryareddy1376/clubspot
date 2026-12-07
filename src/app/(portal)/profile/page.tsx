import { requireActiveMember } from "@/lib/auth/session";
import { ProfileEditorClient } from "@/components/profile/ProfileEditorClient";

export const dynamic = "force-dynamic";

export default async function MyProfilePage() {
  const member = await requireActiveMember();
  return <ProfileEditorClient initialMember={member} />;
}
