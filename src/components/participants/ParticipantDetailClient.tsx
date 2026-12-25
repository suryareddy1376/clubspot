"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarCheck, Trash } from "@phosphor-icons/react";
import type { ParticipantHistoryItem } from "@/lib/data/club-queries";
import type { MemberRole, ParticipantRecord } from "@/lib/types/database";
import { formatDateTime, formatDisplayDate } from "@/lib/utils/format";
import { formatYearOfStudy } from "@/lib/domain/departments";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FieldWrapper, Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { isSuperiorOrAbove } from "@/lib/auth/roles";

export function ParticipantDetailClient({
  initialParticipant,
  history,
  role,
}: {
  initialParticipant: ParticipantRecord;
  history: ParticipantHistoryItem[];
  role: MemberRole;
}) {
  const router = useRouter();
  const [participant, setParticipant] = React.useState(initialParticipant);
  const [editing, setEditing] = React.useState(false);
  const [fullName, setFullName] = React.useState(initialParticipant.full_name);
  const [department, setDepartment] = React.useState(initialParticipant.department);
  const [year, setYear] = React.useState(initialParticipant.year_of_study);
  const [email, setEmail] = React.useState(initialParticipant.email);
  const [phone, setPhone] = React.useState(initialParticipant.phone);

  React.useEffect(() => {
    setParticipant(initialParticipant);
    setFullName(initialParticipant.full_name);
    setDepartment(initialParticipant.department);
    setYear(initialParticipant.year_of_study);
    setEmail(initialParticipant.email);
    setPhone(initialParticipant.phone);
  }, [initialParticipant]);
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [msg, setMsg] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  const attendedCount = history.filter((h) => h.attended).length;

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/participants/${participant.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          department,
          year_of_study: year,
          email,
          phone,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        participant?: ParticipantRecord;
      };
      if (!res.ok || !payload.participant) {
        setMsg({
          tone: "danger",
          message: payload.error ?? "Could not update participant details.",
        });
        return;
      }
      setParticipant(payload.participant);
      setEditing(false);
      setMsg({ tone: "success", message: "Participant details updated." });
    } catch {
      setMsg({ tone: "danger", message: "Network error while saving." });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/participants/${participant.id}`, {
        method: "DELETE",
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({
          tone: "danger",
          message: payload.error ?? "Could not delete participant.",
        });
        setConfirmDelete(false);
        return;
      }
      router.push("/participants");
      router.refresh();
    } catch {
      setMsg({ tone: "danger", message: "Network error while deleting." });
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="av-enter space-y-6">
      <Link
        href="/participants"
        className="inline-flex items-center gap-1.5 caption-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition"
      >
        <ArrowLeft size={16} weight="bold" aria-hidden="true" />
        <span>Back to participants</span>
      </Link>

      <Card className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono title-3 px-2.5 py-0.5 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                {participant.reg_no}
              </span>
              <Badge tone="accent">{participant.department}</Badge>
              {participant.year_of_study ? (
                <Badge tone="neutral">
                  {formatYearOfStudy(participant.year_of_study)}
                </Badge>
              ) : null}
            </div>
            <h1 className="heading-3 text-[var(--text-primary)] pt-1">
              {participant.full_name}
            </h1>
            <p className="body-6 text-[var(--text-secondary)] tabular-nums">
              Attended {attendedCount} of {history.length} registered event(s)
            </p>
          </div>

          {isSuperiorOrAbove(role) ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setEditing((prev) => !prev)}
              >
                {editing ? "Cancel edit" : "Edit details"}
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash size={15} weight="bold" aria-hidden="true" />
                <span>Delete</span>
              </Button>
            </div>
          ) : null}
        </div>

        {msg ? <InlineAlert tone={msg.tone} message={msg.message} /> : null}

        {editing && isSuperiorOrAbove(role) ? (
          <form onSubmit={handleSave} className="space-y-4 pt-3 border-t border-[var(--border-subtle)]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FieldWrapper id="pt-name" label="Full name" required>
                <Input
                  id="pt-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </FieldWrapper>
              <FieldWrapper id="pt-dept" label="Department" required>
                <Input
                  id="pt-dept"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  required
                />
              </FieldWrapper>
              <FieldWrapper id="pt-year" label="Year of study">
                <Input
                  id="pt-year"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                />
              </FieldWrapper>
              <FieldWrapper id="pt-email" label="Email">
                <Input
                  id="pt-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </FieldWrapper>
              <FieldWrapper id="pt-phone" label="Phone">
                <Input
                  id="pt-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </FieldWrapper>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" loading={saving}>
                Save changes
              </Button>
            </div>
          </form>
        ) : (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--border-subtle)]">
            <div>
              <dt className="caption-4 text-[var(--text-muted)]">Email</dt>
              <dd className="body-5 text-[var(--text-primary)]">
                {participant.email || "Not recorded"}
              </dd>
            </div>
            <div>
              <dt className="caption-4 text-[var(--text-muted)]">Phone</dt>
              <dd className="body-5 text-[var(--text-primary)] font-mono">
                {participant.phone || "Not recorded"}
              </dd>
            </div>
          </dl>
        )}
      </Card>

      {/* Event History */}
      <section aria-labelledby="history-heading" className="space-y-3">
        <div className="space-y-1">
          <p className="kicker-index">/ Event Timeline</p>
          <h2 id="history-heading" className="heading-6 text-[var(--text-primary)]">
            Event participation history
          </h2>
        </div>

        {history.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck size={24} weight="bold" aria-hidden="true" />}
            title="No event history yet"
            description="This participant has not been registered for any club events yet."
          />
        ) : (
          <div className="space-y-2.5">
            {history.map((item) => (
              <Card
                key={item.registrationId}
                padding="sm"
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:border-[var(--border-strong)] club-transition"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/events/${item.eventId}`}
                      className="title-3 text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline underline-offset-4"
                    >
                      {item.eventName}
                    </Link>
                    <Badge tone={item.attended ? "success" : "neutral"}>
                      {item.attended ? "Present" : "Absent"}
                    </Badge>
                  </div>
                  <p className="caption-5 text-[var(--text-muted)]">
                    {formatDisplayDate(item.eventDate)} · {item.venue}
                    {item.attended && item.markedAt
                      ? ` · Marked ${formatDateTime(item.markedAt)}`
                      : ""}
                  </p>
                </div>

                {isSuperiorOrAbove(role) && item.marks !== null ? (
                  <div className="sm:text-right shrink-0 space-y-1">
                    <p className="body-4 font-mono tabular-nums text-[var(--text-primary)]">
                      {item.marks} / {item.maxMarks}
                    </p>
                    {item.roundBreakdown && item.roundBreakdown.length > 0 ? (
                      <div className="flex flex-wrap sm:justify-end gap-1">
                        {item.roundBreakdown.map((rb) => (
                          <span
                            key={rb.roundId}
                            className="inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] caption-5 font-mono text-[var(--text-secondary)]"
                          >
                            {rb.roundName}: {rb.marks ?? "—"} / {rb.maxMarks}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {item.remarks ? (
                      <p className="caption-5 text-[var(--text-secondary)]">
                        {item.remarks}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete participant?"
        description={`This will permanently delete ${participant.full_name} (${participant.reg_no}) along with all their event registrations, attendance logs, and marks.`}
        confirmLabel="Delete participant"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
