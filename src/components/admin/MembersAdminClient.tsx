"use client";

import * as React from "react";
import {
  Key,
  MagnifyingGlass,
  Plus,
  ShieldCheck,
  Trash,
  UserCheck,
  UserMinus,
  X,
} from "@phosphor-icons/react";
import type { MemberRecord, MemberRole } from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FieldWrapper, Input, Select } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { MemberAvatar } from "@/components/shared/MemberAvatar";

const ROLE_SUMMARY: Record<MemberRole, string> = {
  superior: "Full access: events, marks, Drive files & member permissions",
  super_admin: "Full portal access and private activity audit",
  member: "Volunteer access: events, attendance & participant history",
};

export function MembersAdminClient({
  initialMembers,
  currentMemberId,
  adminConfigured,
}: {
  initialMembers: MemberRecord[];
  currentMemberId: string;
  adminConfigured: boolean;
}) {
  const [members, setMembers] = React.useState(initialMembers);
  React.useEffect(() => {
    setMembers(initialMembers);
  }, [initialMembers]);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [role, setRole] = React.useState<MemberRole>("member");
  const [department, setDepartment] = React.useState("");
  const [year, setYear] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [modalError, setModalError] = React.useState<string | null>(null);

  const [pendingToggle, setPendingToggle] = React.useState<MemberRecord | null>(
    null
  );
  const [pendingRemove, setPendingRemove] = React.useState<MemberRecord | null>(
    null
  );
  const [removingId, setRemovingId] = React.useState<string | null>(null);
  const [passwordTarget, setPasswordTarget] =
    React.useState<MemberRecord | null>(null);
  const [resetNewPassword, setResetNewPassword] = React.useState("");
  const [revokeSessions, setRevokeSessions] = React.useState(true);
  const [resettingPassword, setResettingPassword] = React.useState(false);
  const [resetError, setResetError] = React.useState<string | null>(null);
  const [updatingId, setUpdatingId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger" | "warning";
    message: string;
  } | null>(null);

  React.useEffect(() => {
    setMembers(initialMembers);
  }, [initialMembers]);

  const filteredMembers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.full_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
    );
  }, [members, searchQuery]);

  async function handleCreateMember(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreating(true);
    setModalError(null);
    setFeedback(null);

    try {
      const res = await fetch("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          full_name: fullName,
          role,
          department,
          year_of_study: year,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        member?: MemberRecord;
        onboarding_email_sent?: boolean;
        onboarding_email_error?: string;
      };

      if (!res.ok || !payload.member) {
        setModalError(payload.error ?? "Failed to create member account.");
        return;
      }

      setMembers((prev) => [payload.member!, ...prev]);
      setCreateOpen(false);
      setEmail("");
      setPassword("");
      setFullName("");
      setDepartment("");
      setYear("");
      setRole("member");
      setFeedback({
        tone: payload.onboarding_email_sent ? "success" : "warning",
        message: payload.onboarding_email_sent
          ? `Account created for ${payload.member.email}. Password-setup email sent.`
          : `Account created for ${payload.member.email}, but setup email was not sent${payload.onboarding_email_error ? `: ${payload.onboarding_email_error}` : "."}`,
      });
    } catch {
      setModalError("Network error while creating account.");
    } finally {
      setCreating(false);
    }
  }

  async function handleConfirmRemove() {
    if (!pendingRemove) return;
    const target = pendingRemove;
    setRemovingId(target.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/members/${target.id}`, {
        method: "DELETE",
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to remove member.",
        });
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== target.id));
      setFeedback({
        tone: "success",
        message: `${target.full_name || target.email} was removed from the club.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while removing member.",
      });
    } finally {
      setRemovingId(null);
      setPendingRemove(null);
    }
  }

  async function handleRoleChange(member: MemberRecord, newRole: MemberRole) {
    if (member.role === newRole) return;
    setUpdatingId(member.id);
    setFeedback(null);

    try {
      const res = await fetch(`/api/members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
      });
      const payload = (await res.json()) as {
        error?: string;
        member?: MemberRecord;
      };

      if (!res.ok || !payload.member) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not change member permissions.",
        });
        return;
      }

      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? payload.member! : m))
      );
      setFeedback({
        tone: "success",
        message: `Updated ${member.full_name || member.email} permission to ${newRole === "superior" ? "Superior" : "Member"}.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while updating member permission.",
      });
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleResetPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!passwordTarget) return;
    setResetError(null);
    setFeedback(null);

    if (resetNewPassword.length < 8 || resetNewPassword.length > 128) {
      setResetError("Password must be between 8 and 128 characters.");
      return;
    }

    setResettingPassword(true);
    try {
      const res = await fetch(`/api/members/${passwordTarget.id}/password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPassword: resetNewPassword,
          revokeSessions,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        sessionsRevoked?: boolean;
      };

      if (!res.ok) {
        setResetError(payload.error ?? "Failed to reset password.");
        return;
      }

      const targetEmail = passwordTarget.email;
      setPasswordTarget(null);
      setResetNewPassword("");
      setRevokeSessions(true);
      setFeedback({
        tone: "success",
        message: payload.sessionsRevoked
          ? `Password reset for ${targetEmail} and existing sessions signed out.`
          : `Password reset for ${targetEmail}.`,
      });
    } catch {
      setResetError("Network error while resetting password.");
    } finally {
      setResettingPassword(false);
    }
  }

  async function handleConfirmActiveToggle() {
    if (!pendingToggle) return;
    setUpdatingId(pendingToggle.id);
    setFeedback(null);

    try {
      const nextActive = !pendingToggle.is_active;
      const res = await fetch(`/api/members/${pendingToggle.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const payload = (await res.json()) as {
        error?: string;
        member?: MemberRecord;
      };

      if (!res.ok || !payload.member) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not update account status.",
        });
        return;
      }

      setMembers((prev) =>
        prev.map((m) => (m.id === pendingToggle.id ? payload.member! : m))
      );
      setFeedback({
        tone: "success",
        message: nextActive
          ? `Reactivated ${pendingToggle.email}.`
          : `Deactivated ${pendingToggle.email}. They can no longer sign in.`,
      });
      setPendingToggle(null);
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while updating account status.",
      });
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="av-enter space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div className="space-y-1.5">
          <p className="kicker-index">Access Control</p>
          <h1 className="heading-3 text-[var(--text-primary)]">
            Member Accounts &amp; Permissions
          </h1>
          <p className="body-6 text-[var(--text-secondary)]">
            Add club members, switch permissions between Superior and Member, and manage active access.
          </p>
        </div>

        <Button
          variant="primary"
          size="touch"
          disabled={!adminConfigured}
          onClick={() => {
            setModalError(null);
            setCreateOpen(true);
          }}
          className="shrink-0"
        >
          <Plus size={18} weight="bold" aria-hidden="true" />
          <span>Add member account</span>
        </Button>
      </div>

      {!adminConfigured ? (
        <InlineAlert
          tone="warning"
          title="Amplify Gen 3 backend required for creating new logins"
          message="Connect the AWS Amplify Gen 3 backend to create new member logins. You can still edit existing members' Superior/Member permissions below."
        />
      ) : null}

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      <div className="relative max-w-md">
        <MagnifyingGlass
          size={17}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Filter members by name, email, or permission"
          placeholder="Search name, email, or role…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10 rounded-xl bg-[var(--bg-surface)]"
        />
      </div>

      <div className="space-y-3">
        {filteredMembers.map((m) => {
          const isSelf = m.id === currentMemberId;
          const isBusy = updatingId === m.id;

          return (
            <Card
              key={m.id}
              padding="sm"
              className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 hover:border-[var(--border-strong)] club-transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <MemberAvatar
                  memberId={m.id}
                  fullName={m.full_name}
                  email={m.email}
                  hasPhoto={Boolean(m.photo_path)}
                  photoPath={m.photo_path}
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="title-3 text-[var(--text-primary)] truncate">
                      {m.full_name.trim() || m.email}
                    </span>
                    <Badge tone={m.role !== "member" ? "accent" : "neutral"}>
                      {m.role === "super_admin"
                        ? "Super Admin"
                        : m.role === "superior"
                          ? "Superior"
                          : "Member"}
                    </Badge>
                    <Badge tone={m.is_active ? "success" : "danger"}>
                      {m.is_active ? "Active" : "Deactivated"}
                    </Badge>
                    {isSelf ? <Badge tone="neutral">You</Badge> : null}
                  </div>
                  <p className="caption-2 text-[var(--text-secondary)] truncate">
                    {m.email}
                    {m.department ? ` · ${m.department}` : ""}
                  </p>
                  <p className="caption-5 text-[var(--text-muted)]">
                    {ROLE_SUMMARY[m.role]}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Select
                  aria-label={`Permission for ${m.email}`}
                  value={m.role}
                  disabled={isBusy || isSelf}
                  title={
                    isSelf
                      ? "You cannot demote or deactivate your own account."
                      : undefined
                  }
                  onChange={(e) =>
                    handleRoleChange(m, e.target.value as MemberRole)
                  }
                  className="w-36"
                >
                  <option value="member">Member</option>
                  <option value="superior">Superior</option>
                </Select>

                <Button
                  size="md"
                  variant="secondary"
                  disabled={isBusy || !adminConfigured}
                  onClick={() => {
                    setResetError(null);
                    setResetNewPassword("");
                    setRevokeSessions(true);
                    setPasswordTarget(m);
                  }}
                >
                  <Key size={16} weight="bold" aria-hidden="true" />
                  <span>Reset password</span>
                </Button>

                <Button
                  size="md"
                  variant={m.is_active ? "danger" : "success"}
                  disabled={isBusy || isSelf}
                  title={
                    isSelf
                      ? "You cannot demote or deactivate your own account."
                      : undefined
                  }
                  onClick={() => setPendingToggle(m)}
                >
                  {m.is_active ? (
                    <>
                      <UserMinus size={16} weight="bold" aria-hidden="true" />
                      <span>Deactivate</span>
                    </>
                  ) : (
                    <>
                      <UserCheck size={16} weight="bold" aria-hidden="true" />
                      <span>Activate</span>
                    </>
                  )}
                </Button>

                {m.role !== "super_admin" && !isSelf ? (
                  <Button
                    size="md"
                    variant="danger"
                    disabled={isBusy || removingId === m.id}
                    aria-label={`Remove ${m.email} from club`}
                    onClick={() => setPendingRemove(m)}
                  >
                    <Trash size={16} weight="bold" aria-hidden="true" />
                    <span>Remove</span>
                  </Button>
                ) : null}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Add Member Modal */}
      {createOpen ? (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-[var(--backdrop-scrim)] p-4 sm:p-6 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-member-title"
        >
          <div className="flex min-h-full items-start justify-center sm:items-center">
            <Card
              surface={3}
              style={{ boxShadow: "var(--shadow-menu)" }}
              className="av-enter my-auto w-full max-w-lg max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] overflow-y-auto space-y-5"
            >
            <div className="sticky top-0 z-10 -mx-4 -mt-4 flex items-center justify-between border-b border-[var(--border-subtle)] bg-inherit px-4 pb-3 pt-4 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6">
              <div className="flex items-center gap-2">
                <ShieldCheck size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
                <h2 id="add-member-title" className="heading-6 text-[var(--text-primary)]">
                  Create member account
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close create member dialog"
                onClick={() => setCreateOpen(false)}
                className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>

            {modalError ? <InlineAlert tone="danger" message={modalError} /> : null}

            <form onSubmit={handleCreateMember} className="space-y-4">
              <FieldWrapper id="new-mem-name" label="Full name" required>
                <Input
                  id="new-mem-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Priya Venkatesh"
                  required
                />
              </FieldWrapper>

              <FieldWrapper id="new-mem-email" label="Club email" required>
                <Input
                  id="new-mem-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="priya@klu.ac.in"
                  required
                />
              </FieldWrapper>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FieldWrapper
                  id="new-mem-pass"
                  label="Initial password (optional)"
                  hint="Leave blank to email a setup link"
                >
                  <Input
                    id="new-mem-pass"
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Auto-generated if blank"
                  />
                </FieldWrapper>

                <FieldWrapper id="new-mem-role" label="Permission level" required>
                  <Select
                    id="new-mem-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as MemberRole)}
                  >
                    <option value="member">Member</option>
                    <option value="superior">Superior</option>
                  </Select>
                </FieldWrapper>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FieldWrapper id="new-mem-dept" label="Department">
                  <Input
                    id="new-mem-dept"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="CSE"
                  />
                </FieldWrapper>

                <FieldWrapper id="new-mem-year" label="Year of study">
                  <Input
                    id="new-mem-year"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    placeholder="2nd Year"
                  />
                </FieldWrapper>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  onClick={() => setCreateOpen(false)}
                  disabled={creating}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={creating}>
                  {creating ? "Creating..." : "Create account"}
                </Button>
              </div>
            </form>
            </Card>
          </div>
        </div>
      ) : null}

      {/* Reset Member Password Modal */}
      {passwordTarget ? (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-[var(--backdrop-scrim)] p-4 sm:p-6 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-member-password-title"
        >
          <div className="flex min-h-full items-start justify-center sm:items-center">
            <Card
              surface={3}
              style={{ boxShadow: "var(--shadow-menu)" }}
              className="av-enter my-auto w-full max-w-md space-y-5"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                <div className="flex items-center gap-2">
                  <Key size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
                  <h2 id="reset-member-password-title" className="heading-6 text-[var(--text-primary)]">
                    Reset password
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close reset password dialog"
                  onClick={() => setPasswordTarget(null)}
                  className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X size={18} weight="bold" aria-hidden="true" />
                </button>
              </div>

              <p className="body-6 text-[var(--text-secondary)]">
                Set a new temporary password for{" "}
                <strong className="text-[var(--text-primary)]">
                  {passwordTarget.email}
                </strong>
                . Share it securely and ask them to change it on their Profile page.
              </p>

              {resetError ? <InlineAlert tone="danger" message={resetError} /> : null}

              <form onSubmit={handleResetPassword} className="space-y-4">
                <FieldWrapper
                  id="admin-reset-new-password"
                  label="New password"
                  hint="Minimum 8 characters"
                  required
                >
                  <Input
                    id="admin-reset-new-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    required
                    disabled={resettingPassword}
                  />
                </FieldWrapper>

                <label className="flex items-center gap-2.5 caption-2 text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={revokeSessions}
                    onChange={(e) => setRevokeSessions(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--accent-cta)]"
                    disabled={resettingPassword}
                  />
                  <span>Sign out this member from all active devices</span>
                </label>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                  <Button
                    variant="secondary"
                    onClick={() => setPasswordTarget(null)}
                    disabled={resettingPassword}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    loading={resettingPassword}
                  >
                    {resettingPassword ? "Resetting..." : "Set new password"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingToggle)}
        title={
          pendingToggle?.is_active
            ? "Deactivate member account?"
            : "Reactivate member account?"
        }
        description={
          pendingToggle?.is_active
            ? `${pendingToggle.email} will immediately lose access and cannot sign in until reactivated.`
            : `${pendingToggle?.email ?? ""} will regain portal access with their assigned role.`
        }
        confirmLabel={
          pendingToggle?.is_active ? "Deactivate account" : "Reactivate account"
        }
        confirmVariant={pendingToggle?.is_active ? "danger" : "success"}
        loading={Boolean(updatingId)}
        onConfirm={handleConfirmActiveToggle}
        onCancel={() => setPendingToggle(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingRemove)}
        title="Remove member from club?"
        description={`${pendingRemove?.email ?? ""} will be permanently removed from ClubSpot and their sign-in account deleted.`}
        confirmLabel="Remove permanently"
        confirmVariant="danger"
        loading={Boolean(removingId)}
        onConfirm={() => void handleConfirmRemove()}
        onCancel={() => setPendingRemove(null)}
      />
    </div>
  );
}
