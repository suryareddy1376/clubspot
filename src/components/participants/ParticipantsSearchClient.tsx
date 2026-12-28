"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  List,
  MagnifyingGlass,
  SquaresFour,
  Trash,
  Users,
} from "@phosphor-icons/react";
import type { MemberRole, ParticipantRecord } from "@/lib/types/database";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import { formatYearOfStudy } from "@/lib/domain/departments";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";

export interface ParticipantListItem extends ParticipantRecord {
  eventsRegistered: number;
  eventsAttended: number;
}

export function ParticipantsSearchClient({
  initialParticipants,
  role = "member",
}: {
  initialParticipants: ParticipantListItem[];
  role?: MemberRole;
}) {
  const router = useRouter();
  const canDelete = isSuperiorOrAbove(role);
  const [query, setQuery] = React.useState("");
  const [viewMode, setViewMode] = React.useState<"cards" | "table">("cards");
  const [items, setItems] = React.useState<ParticipantListItem[]>(initialParticipants);
  const [loading, setLoading] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [pendingDelete, setPendingDelete] = React.useState<{
    mode: "single" | "bulk";
    participant?: ParticipantListItem;
  } | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  const visibleIds = React.useMemo(() => items.map((item) => item.id), [items]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setFeedback(null);
    try {
      if (pendingDelete.mode === "single" && pendingDelete.participant) {
        const target = pendingDelete.participant;
        const res = await fetch(`/api/participants/${target.id}`, {
          method: "DELETE",
        });
        const payload = (await res.json()) as { error?: string };
        if (!res.ok) {
          setFeedback({
            tone: "danger",
            message: payload.error ?? "Could not delete participant.",
          });
          setPendingDelete(null);
          return;
        }
        setItems((prev) => prev.filter((item) => item.id !== target.id));
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(target.id);
          return next;
        });
        setFeedback({
          tone: "success",
          message: `Deleted ${target.full_name} (${target.reg_no}).`,
        });
      } else {
        const ids = Array.from(selectedIds);
        const res = await fetch("/api/participants", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids }),
        });
        const payload = (await res.json()) as {
          error?: string;
          deletedCount?: number;
          deletedIds?: string[];
        };
        if (!res.ok) {
          setFeedback({
            tone: "danger",
            message: payload.error ?? "Could not delete selected participants.",
          });
          setPendingDelete(null);
          return;
        }
        const deletedSet = new Set(payload.deletedIds ?? ids);
        setItems((prev) => prev.filter((item) => !deletedSet.has(item.id)));
        setSelectedIds(new Set());
        setFeedback({
          tone: "success",
          message: `Deleted ${payload.deletedCount ?? deletedSet.size} participant(s).`,
        });
      }
      setPendingDelete(null);
      router.refresh();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while deleting participant(s).",
      });
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  React.useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setItems(initialParticipants);
      setLoading(false);
      return;
    }

    // Fast path: when all initial rows are already in memory (< 100 cap),
    // filter locally for instant 0ms search without network round-trips.
    if (initialParticipants.length < 100) {
      const lower = trimmed.toLowerCase();
      setItems(
        initialParticipants.filter(
          (p) =>
            p.reg_no.toLowerCase().includes(lower) ||
            p.full_name.toLowerCase().includes(lower) ||
            p.department.toLowerCase().includes(lower)
        )
      );
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/participants?q=${encodeURIComponent(trimmed)}&limit=100`,
          { cache: "no-store", signal: controller.signal }
        );
        if (res.ok && !controller.signal.aborted) {
          const payload = (await res.json()) as {
            participants: ParticipantListItem[];
          };
          setItems(payload.participants);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, initialParticipants]);

  return (
    <div className="av-enter space-y-8">
      <div className="space-y-1.5 pb-6 border-b border-[var(--border-subtle)]">
        <p className="kicker-index">Registry</p>
        <h1 className="heading-3 text-[var(--text-primary)]">Participants</h1>
        <p className="body-6 text-[var(--text-secondary)]">
          Look up any student by registration number or name to confirm identity and view their event history.
        </p>
      </div>

      {/* Airbnb Search Pill + Notion View Toggle */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-2xl">
          <MagnifyingGlass
            size={19}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            autoComplete="off"
            name="directory-search"
            aria-label="Search participant by registration number or name"
            placeholder="Search reg no or name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-11 pr-10 min-h-[46px] text-base rounded-full bg-[var(--bg-surface)]"
          />
          {loading ? (
            <span
              role="status"
              aria-label="Searching participants"
              className="club-spinner absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
          ) : null}
        </div>

        <div
          role="group"
          aria-label="Participant layout view"
          className="inline-flex items-center p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] self-start"
        >
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            className={[
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg caption-3 club-transition",
              viewMode === "cards"
                ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            <SquaresFour size={15} weight="bold" aria-hidden="true" />
            <span>Cards</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={[
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg caption-3 club-transition",
              viewMode === "table"
                ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            <List size={15} weight="bold" aria-hidden="true" />
            <span>Table</span>
          </button>
        </div>
      </div>

      {feedback ? <InlineAlert tone={feedback.tone} message={feedback.message} /> : null}

      {canDelete && selectedIds.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 cursor-pointer caption-3 text-[var(--text-secondary)]">
              <input
                type="checkbox"
                aria-label="Select all visible participants"
                checked={allVisibleSelected}
                onChange={toggleSelectAllVisible}
                className="h-4 w-4 rounded border-[var(--border-default)] accent-[var(--accent-primary)]"
              />
              <span>
                {allVisibleSelected ? "Deselect all visible" : "Select all visible"}
              </span>
            </label>
            {selectedIds.size > 0 ? (
              <span className="caption-4 text-[var(--text-muted)] tabular-nums">
                {selectedIds.size} selected
              </span>
            ) : null}
          </div>

          {selectedIds.size > 0 ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIds(new Set())}
              >
                Clear
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setPendingDelete({ mode: "bulk" })}
              >
                <Trash size={14} weight="bold" aria-hidden="true" />
                <span>Delete selected ({selectedIds.size})</span>
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <p className="caption-4 text-[var(--text-muted)]">Searching participant records...</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Users size={24} weight="bold" aria-hidden="true" />}
          title="No participants found"
          description={
            query.trim()
              ? "Check the registration number spelling and try again."
              : "Participants are added automatically when a superior imports an event Excel sheet."
          }
        />
      ) : viewMode === "table" ? (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]">
                  {canDelete ? (
                    <th className="py-3 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible participants in table"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        className="h-4 w-4 rounded border-[var(--border-default)] accent-[var(--accent-primary)]"
                      />
                    </th>
                  ) : null}
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Reg No
                  </th>
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Name
                  </th>
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Department
                  </th>
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Year
                  </th>
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Events Attended
                  </th>
                  <th className="py-3 px-4 text-right caption-3 text-[var(--text-secondary)]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {items.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-[var(--bg-surface-2)] club-transition"
                  >
                    {canDelete ? (
                      <td className="py-3.5 pl-4 pr-2">
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.full_name}`}
                          checked={selectedIds.has(p.id)}
                          onChange={() => toggleSelect(p.id)}
                          className="h-4 w-4 rounded border-[var(--border-default)] accent-[var(--accent-primary)]"
                        />
                      </td>
                    ) : null}
                    <td className="py-3.5 px-4 font-mono caption-3 text-[var(--text-primary)]">
                      <Link
                        href={`/participants/${p.id}`}
                        className="hover:text-[var(--accent-text)] hover:underline underline-offset-4"
                      >
                        {p.reg_no}
                      </Link>
                    </td>
                    <td className="py-3.5 px-4 body-4 text-[var(--text-primary)]">
                      <Link
                        href={`/participants/${p.id}`}
                        className="hover:text-[var(--accent-text)] hover:underline underline-offset-4"
                      >
                        {p.full_name}
                      </Link>
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge tone="neutral">{p.department}</Badge>
                    </td>
                    <td className="py-3.5 px-4 caption-3 text-[var(--text-secondary)] whitespace-nowrap">
                      {formatYearOfStudy(p.year_of_study) || "-"}
                    </td>
                    <td className="py-3.5 px-4 font-mono caption-3 tabular-nums text-[var(--text-secondary)]">
                      {p.eventsAttended} / {p.eventsRegistered}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-3">
                        <Link
                          href={`/participants/${p.id}`}
                          className="inline-flex items-center gap-1 caption-3 text-[var(--accent-text)] hover:underline underline-offset-4"
                        >
                          <span>View history</span>
                          <ArrowRight size={13} weight="bold" aria-hidden="true" />
                        </Link>
                        {canDelete ? (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            aria-label={`Delete ${p.full_name}`}
                            onClick={() =>
                              setPendingDelete({ mode: "single", participant: p })
                            }
                          >
                            <Trash size={14} weight="bold" aria-hidden="true" />
                            <span>Delete</span>
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {items.map((p) => (
            <Card
              key={p.id}
              padding="sm"
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:border-[var(--accent-border)] hover:bg-[var(--bg-surface-2)] club-transition"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {canDelete ? (
                  <input
                    type="checkbox"
                    aria-label={`Select ${p.full_name}`}
                    checked={selectedIds.has(p.id)}
                    onChange={() => toggleSelect(p.id)}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--border-default)] accent-[var(--accent-primary)]"
                  />
                ) : null}
                <Link href={`/participants/${p.id}`} className="min-w-0 flex-1 space-y-1 group">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono body-4 px-2 py-0.5 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                      {p.reg_no}
                    </span>
                    <span className="title-3 text-[var(--text-primary)] group-hover:text-[var(--accent-text)] club-transition">
                      {p.full_name}
                    </span>
                    <Badge tone="neutral">{p.department}</Badge>
                    {p.year_of_study ? (
                      <span className="caption-5 text-[var(--text-muted)]">
                        {formatYearOfStudy(p.year_of_study)}
                      </span>
                    ) : null}
                  </div>
                  <p className="caption-5 text-[var(--text-muted)] tabular-nums">
                    Attended {p.eventsAttended} of {p.eventsRegistered} registered event(s)
                  </p>
                </Link>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href={`/participants/${p.id}`}
                  className="inline-flex items-center gap-1.5 caption-3 text-[var(--accent-text)] hover:underline underline-offset-4"
                >
                  <span>View history</span>
                  <ArrowRight size={14} weight="bold" aria-hidden="true" />
                </Link>
                {canDelete ? (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    aria-label={`Delete ${p.full_name}`}
                    onClick={() =>
                      setPendingDelete({ mode: "single", participant: p })
                    }
                  >
                    <Trash size={14} weight="bold" aria-hidden="true" />
                    <span>Delete</span>
                  </Button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={
          pendingDelete?.mode === "bulk"
            ? `Delete ${selectedIds.size} participant(s)?`
            : "Delete participant?"
        }
        description={
          pendingDelete?.mode === "bulk"
            ? `This will permanently delete ${selectedIds.size} selected participant(s) along with all their event registrations, attendance logs, and marks.`
            : pendingDelete?.participant
              ? `This will permanently delete ${pendingDelete.participant.full_name} (${pendingDelete.participant.reg_no}) along with all their event registrations, attendance logs, and marks.`
              : ""
        }
        confirmLabel={
          pendingDelete?.mode === "bulk"
            ? `Delete ${selectedIds.size} participant(s)`
            : "Delete participant"
        }
        confirmVariant="danger"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
