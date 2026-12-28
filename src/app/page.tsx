import { getCurrentMemberContext } from "@/lib/auth/session";
import { MainLandingClient } from "@/components/home/MainLandingClient";
import "@/components/home/home.css";

// Dynamically render with the visitor's real session state so signed-in users
// see "Open Dashboard" / "Open Events" instead of "Sign in".
// getServerBackendContext() fast-paths signed-out visitors with zero network calls.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HomePage() {
  const ctx = await getCurrentMemberContext();
  const signedInRole = ctx.configured && ctx.member ? ctx.member.role : null;
  const signedInName = ctx.configured && ctx.member ? ctx.member.full_name : null;

  return (
    <div className="home-theme">
      <MainLandingClient
        signedInRole={signedInRole}
        signedInName={signedInName}
      />
    </div>
  );
}
