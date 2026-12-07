"use client";

import * as React from "react";
import { Plus, ShieldCheck, UserCheck, UserMinus, X } from "@phosphor-icons/react";
import type { MemberRecord, MemberRole } from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FieldWrapper, Input, Select } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { MemberAvatar } from "@/components/shared/MemberAvatar";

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
  const [createOpen, setCreateOpen] = React.useState(false);

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [role, setRole] = React.useState<MemberRole>("member");
  const [department, setDepartment] = React.useState("");
  const [year, setYear] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  const [pendingToggle, setPendingToggle] = React.useState<MemberRecord | null>(
    null
  );
  const [updatingId, setUpdatingId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger" | "warning";
    message: string;
  } | null>(null);

  async function handleCreateMember(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreating(true);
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
      };

      if (!res.ok || !payload.member) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to create member account.",
        });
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
        tone: "success",
        message: `Account created for ${payload.member.email}.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while creating account.",
      });
    } finally {
      setCreating(false);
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
          message: payload.error ?? "Could not change member role.",
        });
        return;
      }

      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? payload.member! : m))
      );
      setFeedback({
        tone: "success",
        message: `Updated ${member.full_name || member.email} to ${newRole}.`,
      });
    } finally {
      setUpdatingId(null);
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
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="av-enter space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div className="space-y-1.5">
          <p className="kicker-index">Access Control</p>
          <h1 className="heading-3 text-[var(--text-primary)]">
            Member Accounts
          </h1>
          <p className="body-6 text-[var(--text-secondary)]">
            Provision member logins, update roles, and deactivate accounts.
          </p>
        </div>

        <Button
          variant="primary"
          size="touch"
          disabled={!adminConfigured}
          onClick={() => setCreateOpen(true)}
          className="shrink-0"
        >
          <Plus size={18} weight="bold" aria-hidden="true" />
          <span>Add member account</span>
        </Button>
      </div>

      {!adminConfigured ? (
        <InlineAlert
          tone="warning"
          title="Service role key required"
          message="Add SUPABASE_SERVICE_ROLE_KEY to .env.local to provision new member logins from this screen."
        />
      ) : null}

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      <div className="space-y-3">
        {members.map((m) => {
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
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="title-3 text-[var(--text-primary)] truncate">
                      {m.full_name.trim() || m.email}
                    </span>
                    <Badge tone={m.role === "superior" ? "accent" : "neutral"}>
                      {m.role === "superior" ? "Superior" : "Member"}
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
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Select
                  aria-label={`Role for ${m.email}`}
                  value={m.role}
                  disabled={isBusy}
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
                  variant={m.is_active ? "danger" : "success"}
                  disabled={isBusy}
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
              </div>
            </Card>
          );
        })}
      </div>

      {/* Add Member Modal */}
      {createOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--backdrop-scrim)] backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-member-title"
        >
          <Card surface={3} className="av-enter w-full max-w-lg max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between">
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
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>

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
                  label="Initial password"
                  hint="Minimum 8 characters"
                  required
                >
                  <Input
                    id="new-mem-pass"
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </FieldWrapper>

                <FieldWrapper id="new-mem-role" label="Role" required>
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
    </div>
  );
}
