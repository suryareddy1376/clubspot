"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  EnvelopeSimple,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FieldWrapper, Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { getRoleHome } from "@/lib/auth/roles";
import { createAmplifyBrowserClient } from "@/lib/aws/client";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { BrandMark } from "@/components/shared/BrandMark";
import { loginSchema } from "@/lib/validation/schemas";

interface LoginFormProps {
  backendConfigured: boolean;
  initialBanner?: {
    tone: "warning" | "danger" | "info";
    message: string;
  };
}

export function LoginForm({
  backendConfigured,
  initialBanner,
}: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<{
    email?: string;
    password?: string;
  }>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const authReady = backendConfigured;

  async function performLogin(targetEmail: string, targetPassword: string) {
    setSubmitError(null);
    setFieldErrors({});

    const parsed = loginSchema.safeParse({
      email: targetEmail,
      password: targetPassword,
    });
    if (!parsed.success) {
      const errors: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "email") errors.email = issue.message;
        if (issue.path[0] === "password") errors.password = issue.message;
      }
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      // 1. Rate-limit check on server
      const checkRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: parsed.data.email, action: "check" }),
      });
      if (!checkRes.ok) {
        const errPayload = (await checkRes.json().catch(() => ({}))) as {
          error?: string;
        };
        setSubmitError(
          errPayload.error ?? "Too many login attempts. Please wait and try again."
        );
        return;
      }

      // 2. Authenticate directly against Amplify Gen 3 Auth (writes session cookie)
      const backend = createAmplifyBrowserClient();
      const { error: signInError } = await backend.auth.signIn.email({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (signInError) {
        if (signInError.code === "BANNED_USER") {
          setSubmitError(
            "Your account has been deactivated. Contact a club superior."
          );
        } else if (signInError.status === 0) {
          setSubmitError(
            "Cannot reach authentication server. Check your connection and try again."
          );
        } else {
          setSubmitError("Invalid email or password.");
        }
        return;
      }

      // 3. Verify active ClubSpot member record & fetch role destination
      const verifyRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: parsed.data.email, action: "verify" }),
      });

      const payload = (await verifyRes.json().catch(() => ({}))) as {
        error?: string;
        member?: { role: "member" | "superior" | "super_admin" };
      };

      if (!verifyRes.ok || !payload.member) {
        await backend.auth.signOut().catch(() => undefined);
        setSubmitError(
          payload.error ?? "Sign in failed. Check your credentials and try again."
        );
        return;
      }

      const destination = getRoleHome(payload.member.role);
      router.replace(destination);
      router.refresh();
    } catch {
      setSubmitError(
        "Network error while signing in. Check your connection and try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await performLogin(email, password);
  }

  return (
    <div className="av-enter w-full max-w-md space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 caption-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition"
        >
          <ArrowLeft size={16} weight="bold" aria-hidden="true" />
          <span>Back to ClubSpot home</span>
        </Link>
        <ThemeSwitcher />
      </div>

      <Card className="w-full space-y-6">
        <div className="space-y-2.5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-strong)] flex items-center justify-center shrink-0">
              <BrandMark size={24} />
            </div>
            <div>
              <p className="kicker-index">AWS Club Portal</p>
              <h1 className="heading-5 text-[var(--text-primary)]">
                Sign in to ClubSpot
              </h1>
            </div>
          </div>
          <p className="body-6 text-[var(--text-secondary)]">
            Private workspace for AWS Student Builder Group attendance, participants, marks, and files.
          </p>
        </div>

        {!backendConfigured ? (
          <InlineAlert
            tone="warning"
            title="Backend pending"
            message="AWS Amplify Gen 3 backend variables are not configured yet. Run 'aws amplifygen3 local run' locally or deploy the app."
          />
        ) : null}

        {initialBanner ? (
          <InlineAlert tone={initialBanner.tone} message={initialBanner.message} />
        ) : null}

        {submitError ? (
          <InlineAlert tone="danger" message={submitError} />
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <FieldWrapper
            id="login-email"
            label="Club email"
            error={fieldErrors.email}
            required
          >
            <div className="relative">
              <EnvelopeSimple
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                aria-hidden="true"
              />
              <Input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="name@klu.ac.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                hasError={Boolean(fieldErrors.email)}
                className="pl-10"
                disabled={!authReady || submitting}
              />
            </div>
          </FieldWrapper>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="login-password"
                className="title-4 text-[var(--text-primary)]"
              >
                Password <span className="text-[var(--danger-text)]">*</span>
              </label>
              <Link
                href="/forgot-password"
                className="caption-4 text-[var(--accent-text)] hover:underline club-transition"
              >
                Forgot password?
              </Link>
            </div>
            <Input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hasError={Boolean(fieldErrors.password)}
              disabled={!authReady || submitting}
            />
            {fieldErrors.password ? (
              <p className="caption-4 text-[var(--danger-text)]">
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="touch"
            loading={submitting}
            disabled={!authReady}
            className="w-full"
          >
            <span>{submitting ? "Signing in..." : "Sign in"}</span>
            <ArrowRight size={17} weight="bold" aria-hidden="true" />
          </Button>
        </form>

        <p className="caption-5 text-[var(--text-muted)] text-center pt-3 border-t border-[var(--border-subtle)]">
          Public registration is disabled. Ask a superior if you need an account.
        </p>
      </Card>
    </div>
  );
}
