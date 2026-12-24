"use client";

import * as React from "react";
import { Key } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FieldWrapper, Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { createAmplifyBrowserClient } from "@/lib/aws/client";
import { changePasswordSchema } from "@/lib/validation/schemas";

export function ChangePasswordCard() {
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);
  const [saving, setSaving] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setFieldErrors({});

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      const next: {
        currentPassword?: string;
        newPassword?: string;
        confirmPassword?: string;
      } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "currentPassword") {
          next.currentPassword = issue.message;
        }
        if (issue.path[0] === "newPassword") next.newPassword = issue.message;
        if (issue.path[0] === "confirmPassword") {
          next.confirmPassword = issue.message;
        }
      }
      setFieldErrors(next);
      return;
    }

    setSaving(true);
    try {
      const backend = createAmplifyBrowserClient();
      const { error } = await backend.auth.changePassword({
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
      });

      if (error) {
        if (error.code === "INVALID_PASSWORD" || error.status === 400) {
          setFeedback({
            tone: "danger",
            message:
              error.code === "PASSWORD_TOO_SHORT"
                ? "New password must be at least 8 characters."
                : "Current password is incorrect.",
          });
        } else if (error.status === 0) {
          setFeedback({
            tone: "danger",
            message: "Cannot reach the authentication server. Try again.",
          });
        } else {
          setFeedback({
            tone: "danger",
            message: "Could not change your password. Please try again.",
          });
        }
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFeedback({
        tone: "success",
        message: "Password updated successfully.",
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while changing password.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="space-y-4">
      <div className="flex items-center gap-2">
        <Key size={18} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
        <h2 className="title-4 text-[var(--text-primary)]">Change Password</h2>
      </div>

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <FieldWrapper
          id="change-current-password"
          label="Current password"
          error={fieldErrors.currentPassword}
          required
        >
          <Input
            id="change-current-password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            hasError={Boolean(fieldErrors.currentPassword)}
            disabled={saving}
          />
        </FieldWrapper>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FieldWrapper
            id="change-new-password"
            label="New password"
            hint="Minimum 8 characters"
            error={fieldErrors.newPassword}
            required
          >
            <Input
              id="change-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              hasError={Boolean(fieldErrors.newPassword)}
              disabled={saving}
            />
          </FieldWrapper>

          <FieldWrapper
            id="change-confirm-password"
            label="Confirm new password"
            error={fieldErrors.confirmPassword}
            required
          >
            <Input
              id="change-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              hasError={Boolean(fieldErrors.confirmPassword)}
              disabled={saving}
            />
          </FieldWrapper>
        </div>

        <div className="flex justify-end pt-1">
          <Button type="submit" variant="secondary" size="touch" loading={saving}>
            <Key size={16} weight="bold" aria-hidden="true" />
            <span>{saving ? "Updating..." : "Update password"}</span>
          </Button>
        </div>
      </form>
    </Card>
  );
}
