import { isBackendConfigured } from "@/lib/env";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return (
    <main
      id="main-content"
      style={{ background: "var(--hero-glow)" }}
      className="min-h-screen flex items-center justify-center p-4 sm:p-6"
    >
      <ForgotPasswordForm backendConfigured={isBackendConfigured()} />
    </main>
  );
}
