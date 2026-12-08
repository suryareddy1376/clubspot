import { redirect } from "next/navigation";
import { getCurrentMemberContext } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { LoginForm } from "@/components/auth/LoginForm";
import { getRoleHome } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; setup?: string }>;
}) {
  const ctx = await getCurrentMemberContext();
  if (ctx.configured && ctx.member) {
    redirect(getRoleHome(ctx.member.role));
  }

  const params = await searchParams;

  let initialBanner:
    | { tone: "warning" | "danger" | "info"; message: string }
    | undefined;

  if (ctx.deactivated || params.error === "deactivated") {
    initialBanner = {
      tone: "danger",
      message: "Your account has been deactivated. Contact a club superior.",
    };
  }

  return (
    <main
      id="main-content"
      className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]"
    >
      <LoginForm
        supabaseConfigured={isSupabaseConfigured()}
        initialBanner={initialBanner}
      />
    </main>
  );
}
