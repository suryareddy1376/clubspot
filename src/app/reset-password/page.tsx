import { Suspense } from "react";
import { isBackendConfigured } from "@/lib/env";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const dynamic = "force-dynamic";

export default function ResetPasswordPage() {
  return (
    <main
      id="main-content"
      className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]"
    >
      <Suspense fallback={<div className="caption-2 text-[var(--text-muted)]">Loading...</div>}>
        <ResetPasswordForm backendConfigured={isBackendConfigured()} />
      </Suspense>
    </main>
  );
}
