import { redirect } from "next/navigation";
import { getCurrentMemberContext } from "@/lib/auth/session";
import { isBackendConfigured } from "@/lib/env";
import { LoginForm } from "@/components/auth/LoginForm";
import { HolographicMemberPass } from "@/components/home/HolographicMemberPass";
import { getRoleHome } from "@/lib/auth/roles";
import "@/components/home/home.css";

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
      style={{ background: "var(--hero-glow)" }}
      className="home-theme min-h-screen overflow-x-clip flex items-center justify-center p-4 sm:p-6 lg:p-10"
    >
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 items-center gap-8 lg:gap-12">
        <div className="lg:col-span-6 flex justify-center">
          <LoginForm
            backendConfigured={isBackendConfigured()}
            initialBanner={initialBanner}
          />
        </div>
        <div className="hidden lg:block lg:col-span-6">
          <HolographicMemberPass />
        </div>
      </div>
    </main>
  );
}
