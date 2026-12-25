"use client";

import * as React from "react";
import { CheckCircle, Plus, Trash, UserCheck } from "@phosphor-icons/react";
import type {
  EventVolunteerViewItem,
  MemberRecord,
} from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";

export function EventVolunteersPanel({
  eventId,
  isSuperior,
  initialVolunteers,
  availableMembers,
  onVolunteersChanged,
}: {
  eventId: string;
  isSuperior: boolean;
  initialVolunteers: EventVolunteerViewItem[];
  availableMembers: Pick<
    MemberRecord,
    "id" | "full_name" | "email" | "role" | "department"
  >[];
  onVolunteersChanged?: (volunteers: EventVolunteerViewItem[]) => void;
}) {
  const [volunteers, setVolunteers] =
    React.useState<EventVolunteerViewItem[]>(initialVolunteers);
  React.useEffect(() => {
    setVolunteers(initialVolunteers);
  }, [initialVolunteers]);
  const [selectedMemberId, setSelectedMemberId] = React.useState("");
  const [canMark, setCanMark] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [busyMemberId, setBusyMemberId] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  const assignedIds = React.useMemo(
    () => new Set(volunteers.map((v) => v.member_id)),
    [volunteers]
  );

  const unassignedMembers = React.useMemo(
    () => availableMembers.filter((m) => !assignedIds.has(m.id)),
    [availableMembers, assignedIds]
  );

  function commitVolunteers(next: EventVolunteerViewItem[]) {
    setVolunteers(next);
    onVolunteersChanged?.(next);
  }

  async function handleAddVolunteer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedMemberId) return;
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/events/${eventId}/volunteers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          member_id: selectedMemberId,
          can_mark_attendance: canMark,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        volunteer?: EventVolunteerViewItem;
      };
      if (!res.ok || !payload.volunteer) {
        setMsg({
          tone: "danger",
          message: payload.error ?? "Failed to add volunteer.",
        });
        return;
      }
      const next = [...volunteers, payload.volunteer];
      commitVolunteers(next);
      setSelectedMemberId("");
      setCanMark(true);
      setMsg({
        tone: "success",
        message: `${payload.volunteer.member_name} added to this event.`,
      });
    } catch {
      setMsg({ tone: "danger", message: "Network error while adding volunteer." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleAttendancePermission(v: EventVolunteerViewItem) {
    setBusyMemberId(v.member_id);
    setMsg(null);
    const nextValue = !v.can_mark_attendance;
    try {
      const res = await fetch(`/api/events/${eventId}/volunteers`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          member_id: v.member_id,
          can_mark_attendance: nextValue,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({
          tone: "danger",
          message: payload.error ?? "Could not update permission.",
        });
        return;
      }
      const next = volunteers.map((item) =>
        item.member_id === v.member_id
          ? { ...item, can_mark_attendance: nextValue }
          : item
      );
      commitVolunteers(next);
      setMsg({
        tone: "success",
        message: nextValue
          ? `${v.member_name} can now mark attendance.`
          : `Attendance permission revoked for ${v.member_name}.`,
      });
    } catch {
      setMsg({
        tone: "danger",
        message: "Network error while updating volunteer permission.",
      });
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleRemoveVolunteer(v: EventVolunteerViewItem) {
    setBusyMemberId(v.member_id);
    setMsg(null);
    try {
      const res = await fetch(
        `/api/events/${eventId}/volunteers?member_id=${encodeURIComponent(v.member_id)}`,
        { method: "DELETE" }
      );
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({
          tone: "danger",
          message: payload.error ?? "Could not remove volunteer.",
        });
        return;
      }
      commitVolunteers(volunteers.filter((item) => item.member_id !== v.member_id));
      setMsg({
        tone: "success",
        message: `${v.member_name} removed from this event.`,
      });
    } catch {
      setMsg({
        tone: "danger",
        message: "Network error while removing volunteer.",
      });
    } finally {
      setBusyMemberId(null);
    }
  }

  return (
    <div className="space-y-6">
      {msg ? <InlineAlert tone={msg.tone} message={msg.message} /> : null}

      {isSuperior ? (
        <Card className="space-y-4">
          <div className="space-y-1">
            <h2 className="heading-6 text-[var(--text-primary)]">
              Add volunteer to this event
            </h2>
            <p className="body-6 text-[var(--text-secondary)]">
              Only superiors can assign volunteers. Grant attendance permission to volunteers who are attending this event.
            </p>
          </div>

          <form
            onSubmit={handleAddVolunteer}
            className="flex flex-col sm:flex-row sm:items-end gap-3"
          >
            <div className="flex-1 min-w-[220px] space-y-1.5">
              <label
                htmlFor="volunteer-member-select"
                className="caption-3 text-[var(--text-secondary)]"
              >
                Club member
              </label>
              <Select
                id="volunteer-member-select"
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                required
              >
                <option value="">
                  {unassignedMembers.length === 0
                    ? "All active members are already assigned"
                    : "Select a club member…"}
                </option>
                {unassignedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name || m.email}
                    {m.department ? ` (${m.department})` : ""}
                  </option>
                ))}
              </Select>
            </div>

            <label className="inline-flex items-center gap-2 min-h-[42px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] cursor-pointer caption-3 text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={canMark}
                onChange={(e) => setCanMark(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-default)] accent-[var(--accent-primary)]"
              />
              <span>Allow attendance</span>
            </label>

            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={!selectedMemberId}
            >
              <Plus size={16} weight="bold" aria-hidden="true" />
              <span>Add volunteer</span>
            </Button>
          </form>
        </Card>
      ) : null}

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck size={18} weight="bold" aria-hidden="true" className="text-[var(--accent-text)]" />
            <h2 className="heading-6 text-[var(--text-primary)]">
              Assigned volunteers ({volunteers.length})
            </h2>
          </div>
          <span className="caption-4 text-[var(--text-muted)]">
            {volunteers.filter((v) => v.can_mark_attendance).length} with attendance access
          </span>
        </div>

        {volunteers.length === 0 ? (
          <p className="body-6 text-[var(--text-muted)]">
            No volunteers assigned to this event yet. Only superiors can mark attendance until volunteers are added.
          </p>
        ) : (
          <div className="space-y-2.5">
            {volunteers.map((v) => {
              const isBusy = busyMemberId === v.member_id;
              return (
                <div
                  key={v.id}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-4 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="title-4 text-[var(--text-primary)] truncate">
                        {v.member_name}
                      </p>
                      <Badge
                        tone={v.can_mark_attendance ? "success" : "neutral"}
                      >
                        {v.can_mark_attendance
                          ? "Can mark attendance"
                          : "Assigned (no attendance access)"}
                      </Badge>
                    </div>
                    <p className="caption-5 text-[var(--text-muted)] truncate">
                      {v.member_email}
                      {v.member_department ? ` · ${v.member_department}` : ""}
                    </p>
                  </div>

                  {isSuperior ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant={v.can_mark_attendance ? "secondary" : "primary"}
                        size="sm"
                        disabled={isBusy}
                        onClick={() => void handleToggleAttendancePermission(v)}
                      >
                        <CheckCircle size={14} weight="bold" aria-hidden="true" />
                        <span>
                          {v.can_mark_attendance
                            ? "Revoke attendance"
                            : "Grant attendance"}
                        </span>
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={isBusy}
                        aria-label={`Remove ${v.member_name}`}
                        onClick={() => void handleRemoveVolunteer(v)}
                      >
                        <Trash size={14} weight="bold" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
