"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, EnvelopeSimple, PaperPlaneTilt } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FieldWrapper, Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { BrandMark } from "@/components/shared/BrandMark";
import { createAmplifyBrowserClient } from "@/lib/aws/client";
import { forgotPasswordSchema } from "@/lib/validation/schemas";

export function ForgotPasswordForm({
  backendConfigured,
}: {
  backendConfigured: boolean;
}) {
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [fieldError, setFieldError] = React.useState<string | undefined>();
  const [sent, setSent] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldError(undefined);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? "Enter a valid email.");
      return;
    }

    setSubmitting(true);
    try {
      const backend = createAmplifyBrowserClient();
      const redirectTo = `${window.location.origin}/reset-password`;
      const { error: resetError } = await backend.auth.requestPasswordReset({
        email: parsed.data.email,
        redirectTo,
      });

      if (resetError) {
        if (resetError.code === "over_request_rate_limit" || resetError.status === 429) {
          setError("Too many reset requests. Please wait a minute and try again.");
        } else if (resetError.status === 0) {
          setError("Cannot reach the authentication server. Check your connection.");
        } else {
          setError("Could not request a password reset right now. Try again shortly.");
        }
        return;
      }

      setSent(true);
    } catch {
      setError("Network error while requesting password reset.");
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
              Reset your password
            </h1>
          </div>
        </div>

        {!backendConfigured ? (
          <InlineAlert
            tone="warning"
            title="Backend pending"
            message="AWS Amplify Gen 3 backend variables are not configured yet."
          />
        ) : null}

        {sent ? (
          <div className="space-y-4">
            <InlineAlert
              tone="success"
              title="Check your email"
              message="If an account exists for that email address, we sent a password reset link. Open the link to choose a new password."
            />
            <p className="caption-4 text-[var(--text-muted)]">
              Didn&apos;t receive an email? Wait a minute before trying again, or ask a club Superior to reset your password directly from Member Accounts.
            </p>
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center min-h-[44px] px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] button-md text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] club-transition"
            >
              Return to sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <p className="body-6 text-[var(--text-secondary)]">
              Enter your registered ClubSpot email address and we&apos;ll send you a secure reset link.
            </p>

            {error ? <InlineAlert tone="danger" message={error} /> : null}

            <FieldWrapper
              id="forgot-email"
              label="Club email"
              error={fieldError}
              required
            >
              <div className="relative">
                <EnvelopeSimple
                  size={18}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                  aria-hidden="true"
                />
                <Input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@klu.ac.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  hasError={Boolean(fieldError)}
                  className="pl-10"
                  disabled={!backendConfigured || submitting}
                />
              </div>
            </FieldWrapper>

            <Button
              type="submit"
              variant="primary"
              size="touch"
              loading={submitting}
              disabled={!backendConfigured}
              className="w-full"
            >
              <PaperPlaneTilt size={17} weight="bold" aria-hidden="true" />
              <span>{submitting ? "Sending link..." : "Send reset link"}</span>
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
