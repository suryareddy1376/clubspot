"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ShieldCheck, Trash } from "@phosphor-icons/react";
import type { MemberRecord } from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Modal } from "@/components/ui/Modal";
import { MemberAvatar } from "@/components/shared/MemberAvatar";
import {
  formatActivityActionLabel,
  isUuidString,
} from "@/lib/audit/format-activity";

interface ActivityLogEntry {
  id: string;
  action: string;
  actor_id: string;
  actor_role: string;
  target_type: string | null;
  target_id: string | null;
  target_label: string | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
  actor: {
    id: string;
    full_name: string;
    email: string;
    department: string;
    avatar_url: string | null;
  } | null;
}

interface ActivityMetrics {
  total_actions: number;
  profile_views: number;
  active_members: number;
  most_viewed_profile: {
    target_id: string | null;
    target_label: string | null;
    views: number;
  } | null;
}

const PAGE_SIZE = 50;

function formatTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function targetHref(entry: ActivityLogEntry): string | null {
  if (!entry.target_id) return null;
  if (entry.target_type === "member") return `/members/${entry.target_id}`;
  if (entry.target_type === "event") return `/events/${entry.target_id}`;
  return null;
}

function describeMetadata(metadata: Record<string, unknown>): string {
  const entries = Object.entries(metadata);
  if (entries.length === 0) return "-";
  return entries
    .map(([key, value]) => `${key.replaceAll("_", " ")}: ${String(value)}`)
    .join(" · ");
}

export function ActivityLogClient({ members }: { members: MemberRecord[] }) {
  const [logs, setLogs] = React.useState<ActivityLogEntry[]>([]);
  const [metrics, setMetrics] = React.useState<ActivityMetrics | null>(null);
  const [total, setTotal] = React.useState(0);
  const [offset, setOffset] = React.useState(0);
  const [role, setRole] = React.useState("all");
  const [action, setAction] = React.useState("all");
  const [actorId, setActorId] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [clearing, setClearing] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  React.useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(offset),
      role,
      action,
      actor_id: actorId,
    });
    if (search) params.set("q", search);

    setLoading(true);
    setErrorMessage(null);
    fetch(`/api/admin/activity?${params.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = (await response.json()) as {
          error?: string;
          logs?: ActivityLogEntry[];
          total?: number;
          metrics?: ActivityMetrics;
        };
        if (!response.ok) {
          throw new Error(payload.error ?? "Could not load activity.");
        }
        setLogs(payload.logs ?? []);
        setTotal(payload.total ?? 0);
        setMetrics(payload.metrics ?? null);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setErrorMessage(
          error instanceof Error ? error.message : "Could not load activity."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [action, actorId, offset, role, search]);

  function updateFilter(
    setter: React.Dispatch<React.SetStateAction<string>>,
    value: string
  ) {
    setter(value);
    setOffset(0);
  }

  async function handleClearLogs() {
    setClearing(true);
    setFeedback(null);
    setErrorMessage(null);
    try {
      // Automatic full paginated backup snapshot before clearing activity logs
      if (hasLogs) {
        try {
          const allBackupLogs: ActivityLogEntry[] = [];
          let backupOffset = 0;
          const batchSize = 100;
          while (backupOffset < 50000) {
            const snapshotRes = await fetch(
              `/api/admin/activity?limit=${batchSize}&offset=${backupOffset}`,
              { cache: "no-store" }
            );
            if (!snapshotRes.ok) {
              throw new Error("Could not download activity log backup before clearing.");
            }
            const snapshotData = (await snapshotRes.json()) as {
              logs?: ActivityLogEntry[];
              total?: number;
            };
            const batch = snapshotData.logs ?? [];
            allBackupLogs.push(...batch);
            const expectedTotal = Number(snapshotData.total ?? allBackupLogs.length);
            if (batch.length < batchSize || allBackupLogs.length >= expectedTotal) {
              break;
            }
            backupOffset += batch.length;
          }
          const blob = new Blob(
            [JSON.stringify({ exported_at: new Date().toISOString(), total: allBackupLogs.length, logs: allBackupLogs }, null, 2)],
            { type: "application/json" }
          );
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `clubspot-activity-backup-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 10000);
        } catch (backupErr) {
          throw new Error(
            backupErr instanceof Error
              ? backupErr.message
              : "Could not download backup before clearing activity log."
          );
        }
      }

      const response = await fetch("/api/admin/activity", {
        method: "DELETE",
      });
      const payload = (await response.json()) as {
        error?: string;
        deleted_count?: number;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not clear activity log.");
      }
      const deletedCount = Number(payload.deleted_count ?? 0);
      setLogs([]);
      setTotal(0);
      setOffset(0);
      setMetrics({
        total_actions: 0,
        profile_views: 0,
        active_members: 0,
        most_viewed_profile: null,
      });
      setConfirmOpen(false);
      setFeedback({
        tone: "success",
        message:
          deletedCount === 0
            ? "Activity log is already empty."
            : `Cleared ${deletedCount} activity log ${deletedCount === 1 ? "entry" : "entries"}.`,
      });
    } catch (error: unknown) {
      setConfirmOpen(false);
      setFeedback({
        tone: "danger",
        message:
          error instanceof Error
            ? error.message
            : "Could not clear activity log.",
      });
    } finally {
      setClearing(false);
    }
  }

  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + PAGE_SIZE, total);
  const hasLogs = total > 0 || (metrics?.total_actions ?? 0) > 0;

  return (
    <div className="av-enter space-y-6">
      <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="heading-3 text-[var(--text-primary)]">Activity log</h1>
          <p className="body-6 text-[var(--text-secondary)]">
            Member and superior activity from the last 24 hours and beyond.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">
            <ShieldCheck size={14} weight="bold" aria-hidden="true" />
            Restricted audit view
          </Badge>
          <Button
            variant="danger"
            size="sm"
            disabled={loading || clearing || !hasLogs}
            onClick={() => setConfirmOpen(true)}
          >
            <Trash size={14} weight="bold" aria-hidden="true" />
            Clear log
          </Button>
        </div>
      </div>

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      <Modal
        open={confirmOpen}
        title="Clear activity log?"
        description="This permanently deletes all activity log entries for every member and superior, even if filters are active. This cannot be undone."
        onClose={() => {
          if (!clearing) setConfirmOpen(false);
        }}
      >
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            size="touch"
            disabled={clearing}
            onClick={() => setConfirmOpen(false)}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            size="touch"
            loading={clearing}
            onClick={() => void handleClearLogs()}
          >
            <Trash size={16} weight="bold" aria-hidden="true" />
            Clear all logs
          </Button>
        </div>
      </Modal>

      <section aria-label="Activity summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="space-y-2">
          <p className="caption-3 text-[var(--text-muted)]">Actions · 24h</p>
          <p className="heading-4 tabular-nums text-[var(--text-primary)]">
            {metrics?.total_actions ?? "-"}
          </p>
        </Card>
        <Card className="space-y-2">
          <p className="caption-3 text-[var(--text-muted)]">Profile views · 24h</p>
          <p className="heading-4 tabular-nums text-[var(--text-primary)]">
            {metrics?.profile_views ?? "-"}
          </p>
        </Card>
        <Card className="space-y-2">
          <p className="caption-3 text-[var(--text-muted)]">Active members · 24h</p>
          <p className="heading-4 tabular-nums text-[var(--text-primary)]">
            {metrics?.active_members ?? "-"}
          </p>
        </Card>
        <Card className="space-y-2">
          <p className="caption-3 text-[var(--text-muted)]">Most viewed profile · 24h</p>
          {metrics?.most_viewed_profile?.target_id ? (
            <div className="flex items-baseline justify-between gap-2">
              <Link
                href={`/members/${metrics.most_viewed_profile.target_id}`}
                className="title-4 truncate text-[var(--text-primary)] hover:text-[var(--accent-text)]"
              >
                {metrics.most_viewed_profile.target_label || "Member profile"}
              </Link>
              <span className="caption-3 tabular-nums text-[var(--text-muted)]">
                {metrics.most_viewed_profile.views} views
              </span>
            </div>
          ) : (
            <p className="body-6 text-[var(--text-muted)]">No profile views</p>
          )}
        </Card>
      </section>

      <Card className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="space-y-1">
            <span className="caption-4 text-[var(--text-muted)]">Role</span>
            <select
              value={role}
              onChange={(event) => updateFilter(setRole, event.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-base lg:text-sm text-[var(--text-primary)]"
            >
              <option value="all">All roles</option>
              <option value="superior">Superior</option>
              <option value="member">Member</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="caption-4 text-[var(--text-muted)]">Activity</span>
            <select
              value={action}
              onChange={(event) => updateFilter(setAction, event.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-base lg:text-sm text-[var(--text-primary)]"
            >
              <option value="all">All activity</option>
              <option value="profile">Profile views & updates</option>
              <option value="events">Events & attendance</option>
              <option value="files">Confidential files</option>
              <option value="members">Member management</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="caption-4 text-[var(--text-muted)]">Member</span>
            <select
              value={actorId}
              onChange={(event) => updateFilter(setActorId, event.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-base lg:text-sm text-[var(--text-primary)]"
            >
              <option value="all">All members</option>
              {members
                .filter((member) => member.role !== "super_admin")
                .map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.full_name || member.email}
                  </option>
                ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="caption-4 text-[var(--text-muted)]">Target search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setOffset(0);
              }}
              maxLength={120}
              placeholder="Profile, event, or file"
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-base lg:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </label>
        </div>

        {errorMessage ? (
          <InlineAlert tone="danger" message={errorMessage} />
        ) : null}

        {/* Desktop table (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-surface)]">
                {["Time", "Actor", "Action", "Target", "Details"].map((heading) => (
                  <th
                    key={heading}
                    className="px-3 py-3 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-3 py-12 text-center body-6 text-[var(--text-muted)]">
                    Loading activity...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-12 text-center body-6 text-[var(--text-muted)]">
                    No matching activity found.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const href = targetHref(entry);
                  return (
                    <tr
                      key={entry.id}
                      className="border-b border-[var(--border-subtle)] last:border-0"
                    >
                      <td className="whitespace-nowrap px-3 py-3 caption-4 text-[var(--text-secondary)]">
                        {formatTime(entry.created_at)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <MemberAvatar
                            memberId={entry.actor_id}
                            fullName={entry.actor?.full_name ?? ""}
                            email={entry.actor?.email ?? ""}
                            hasPhoto={Boolean(entry.actor?.avatar_url)}
                            photoPath={entry.actor?.avatar_url ?? null}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="body-6 truncate text-[var(--text-primary)]">
                              {entry.actor?.full_name || entry.actor?.email || "Member"}
                            </p>
                            <Badge tone={entry.actor_role === "superior" ? "accent" : "neutral"}>
                              {entry.actor_role === "superior" ? "Superior" : "Member"}
                            </Badge>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={entry.action.includes("deleted") ? "danger" : "neutral"}>
                          {formatActivityActionLabel(entry.action)}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 body-6 text-[var(--text-secondary)]">
                        {href ? (
                          <Link href={href} className="text-[var(--accent-text)] hover:underline">
                            {entry.target_label && !isUuidString(entry.target_label)
                              ? entry.target_label
                              : entry.target_type
                                ? entry.target_type.charAt(0).toUpperCase() +
                                  entry.target_type.slice(1)
                                : "View item"}
                          </Link>
                        ) : entry.target_label && !isUuidString(entry.target_label) ? (
                          entry.target_label
                        ) : (
                          entry.target_type || "-"
                        )}
                      </td>
                      <td className="max-w-72 px-3 py-3 caption-4 text-[var(--text-muted)]">
                        <details>
                          <summary className="cursor-pointer min-h-[36px] inline-flex items-center">View details</summary>
                          <p className="mt-1 whitespace-normal break-words">
                            {describeMetadata(entry.metadata)}
                          </p>
                          {entry.ip_address ? (
                            <p className="mt-1">IP: {entry.ip_address}</p>
                          ) : null}
                        </details>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile stacked rows (< md) */}
        <div className="md:hidden space-y-3">
          {loading ? (
            <p className="py-8 text-center body-6 text-[var(--text-muted)]">Loading activity...</p>
          ) : logs.length === 0 ? (
            <p className="py-8 text-center body-6 text-[var(--text-muted)]">No matching activity found.</p>
          ) : (
            logs.map((entry) => {
              const href = targetHref(entry);
              return (
                <div
                  key={entry.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MemberAvatar
                        memberId={entry.actor_id}
                        fullName={entry.actor?.full_name ?? ""}
                        email={entry.actor?.email ?? ""}
                        hasPhoto={Boolean(entry.actor?.avatar_url)}
                        photoPath={entry.actor?.avatar_url ?? null}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="body-5 truncate text-[var(--text-primary)]">
                          {entry.actor?.full_name || entry.actor?.email || "Member"}
                        </p>
                        <p className="caption-5 text-[var(--text-muted)]">
                          {formatTime(entry.created_at)}
                        </p>
                      </div>
                    </div>
                    <Badge tone={entry.actor_role === "superior" ? "accent" : "neutral"}>
                      {entry.actor_role === "superior" ? "Superior" : "Member"}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={entry.action.includes("deleted") ? "danger" : "neutral"}>
                      {formatActivityActionLabel(entry.action)}
                    </Badge>
                    <span className="caption-4 text-[var(--text-secondary)] truncate">
                      {href ? (
                        <Link href={href} className="text-[var(--accent-text)] hover:underline">
                          {entry.target_label && !isUuidString(entry.target_label)
                            ? entry.target_label
                            : entry.target_type
                              ? entry.target_type.charAt(0).toUpperCase() +
                                entry.target_type.slice(1)
                              : "View item"}
                        </Link>
                      ) : entry.target_label && !isUuidString(entry.target_label) ? (
                        entry.target_label
                      ) : (
                        entry.target_type || "-"
                      )}
                    </span>
                  </div>

                  <details className="caption-4 text-[var(--text-muted)] border-t border-[var(--border-subtle)] pt-2">
                    <summary className="cursor-pointer min-h-[36px] inline-flex items-center font-medium">
                      View details
                    </summary>
                    <p className="mt-1 whitespace-normal break-words">
                      {describeMetadata(entry.metadata)}
                    </p>
                    {entry.ip_address ? <p className="mt-1">IP: {entry.ip_address}</p> : null}
                  </details>
                </div>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
          <p className="caption-4 text-[var(--text-muted)]">
            {pageStart}–{pageEnd} of {total}
          </p>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
            >
              <ArrowLeft size={14} weight="bold" aria-hidden="true" />
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={offset + PAGE_SIZE >= total || loading}
              onClick={() => setOffset((current) => current + PAGE_SIZE)}
            >
              Next
              <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
