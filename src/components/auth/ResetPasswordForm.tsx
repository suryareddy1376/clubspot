"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle, Key } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FieldWrapper, Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { BrandMark } from "@/components/shared/BrandMark";
import { createAmplifyBrowserClient } from "@/lib/aws/client";
import { resetPasswordSchema } from "@/lib/validation/schemas";

export function ResetPasswordForm({
  backendConfigured,
}: {
  backendConfigured: boolean;
}) {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<{
    password?: string;
    confirmPassword?: string;
  }>({});
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    if (!token) {
      setError("Reset token is missing. Open the link from your email again.");
      return;
    }

    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      const next: { password?: string; confirmPassword?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "password") next.password = issue.message;
        if (issue.path[0] === "confirmPassword") {
          next.confirmPassword = issue.message;
        }
      }
      setFieldErrors(next);
      return;
    }

    setSubmitting(true);
    try {
      const backend = createAmplifyBrowserClient();
      const { error: resetError } = await backend.auth.resetPassword({
        token,
        newPassword: parsed.data.password,
      });

      if (resetError) {
        if (resetError.code === "PASSWORD_TOO_SHORT") {
          setError("Password must be at least 8 characters long.");
        } else if (resetError.status === 0) {
          setError("Cannot reach the authentication server. Check your connection.");
        } else {
          setError(
            "This reset link is invalid or has expired. Request a new reset link."
          );
        }
        return;
      }

      setDone(true);
      setPassword("");
      setConfirmPassword("");
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="av-enter w-full max-w-md space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 caption-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition"
        >
          <ArrowLeft size={16} weight="bold" aria-hidden="true" />
          <span>Back to sign in</span>
        </Link>
        <ThemeSwitcher />
      </div>

      <Card className="w-full space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-strong)] flex items-center justify-center shrink-0">
            <BrandMark size={24} />
          </div>
          <div>
            <p className="kicker-index">Account Recovery</p>
            <h1 className="heading-5 text-[var(--text-primary)]">
              Set new password
            </h1>
          </div>
        </div>

        {done ? (
          <div className="space-y-4">
            <InlineAlert
              tone="success"
              title="Password updated"
              message="Your password has been reset successfully. You can now sign in with your new password."
            />
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[var(--accent-cta)] text-[var(--accent-fg)] border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] button-md club-transition"
            >
              <CheckCircle size={18} weight="bold" aria-hidden="true" />
              <span>Sign in with new password</span>
            </Link>
          </div>
        ) : !token ? (
          <div className="space-y-4">
            <InlineAlert
              tone="warning"
              title="Missing or invalid link"
              message="This page must be opened from a password reset email link."
            />
            <Link
              href="/forgot-password"
              className="inline-flex w-full items-center justify-center min-h-[44px] px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] button-md text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] club-transition"
            >
              Request a new reset link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error ? <InlineAlert tone="danger" message={error} /> : null}

            <FieldWrapper
              id="reset-new-password"
              label="New password"
              hint="Minimum 8 characters"
              error={fieldErrors.password}
              required
            >
              <Input
                id="reset-new-password"
                type="password"
                autoComplete="new-password"
                placeholder="Enter a new password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                hasError={Boolean(fieldErrors.password)}
                disabled={!backendConfigured || submitting}
              />
            </FieldWrapper>

            <FieldWrapper
              id="reset-confirm-password"
              label="Confirm new password"
              error={fieldErrors.confirmPassword}
              required
            >
              <Input
                id="reset-confirm-password"
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                hasError={Boolean(fieldErrors.confirmPassword)}
                disabled={!backendConfigured || submitting}
              />
            </FieldWrapper>

            <Button
              type="submit"
              variant="primary"
              size="touch"
              loading={submitting}
              disabled={!backendConfigured}
              className="w-full"
            >
              <Key size={17} weight="bold" aria-hidden="true" />
              <span>{submitting ? "Updating..." : "Update password"}</span>
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
