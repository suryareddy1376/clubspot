import { isBackendConfigured } from "@/lib/env";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return (
    <main
      id="main-content"
      className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]"
    >
      <ForgotPasswordForm backendConfigured={isBackendConfigured()} />
    </main>
  );
}
