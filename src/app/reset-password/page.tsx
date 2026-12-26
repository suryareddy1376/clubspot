import { Suspense } from "react";
import { isBackendConfigured } from "@/lib/env";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const dynamic = "force-dynamic";

export default function ResetPasswordPage() {
  return (
    <main
      id="main-content"
      style={{ background: "var(--hero-glow)" }}
      className="min-h-screen flex items-center justify-center p-4 sm:p-6"
    >
      <Suspense fallback={<div className="caption-2 text-[var(--text-muted)]">Loading...</div>}>
        <ResetPasswordForm backendConfigured={isBackendConfigured()} />
      </Suspense>
    </main>
  );
}
