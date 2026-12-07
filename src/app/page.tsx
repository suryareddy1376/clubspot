import { getCurrentMemberContext } from "@/lib/auth/session";
import { MainLandingClient } from "@/components/home/MainLandingClient";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export default async function HomePage() {
  const ctx = await getCurrentMemberContext();

  return (
    <MainLandingClient
      signedInRole={ctx.member?.role ?? null}
      signedInName={
        ctx.member ? ctx.member.full_name.trim() || ctx.member.email : null
      }
    />
  );
}
