"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  List,
  MagnifyingGlass,
  SquaresFour,
  Users,
} from "@phosphor-icons/react";
import type { ParticipantRecord } from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/FormControls";

export interface ParticipantListItem extends ParticipantRecord {
  eventsRegistered: number;
  eventsAttended: number;
}

export function ParticipantsSearchClient({
  initialParticipants,
}: {
  initialParticipants: ParticipantListItem[];
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState("");
  const [viewMode, setViewMode] = React.useState<"cards" | "table">("cards");
  const [items, setItems] = React.useState<ParticipantListItem[]>(initialParticipants);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  React.useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setItems(initialParticipants);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/participants?q=${encodeURIComponent(trimmed)}&limit=100`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const payload = (await res.json()) as {
            participants: ParticipantListItem[];
          };
          setItems(payload.participants);
        }
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => clearTimeout(timer);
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
            ref={inputRef}
            type="search"
            aria-label="Search participant by registration number or name"
            placeholder="Search by registration number (e.g. 99220041001) or student name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-11 min-h-[48px] text-base rounded-full bg-[var(--bg-surface)]"
          />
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
                    Events Attended
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {items.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-[var(--bg-surface-2)] club-transition"
                  >
                    <td className="py-3.5 px-4 font-mono caption-3 text-[var(--text-primary)]">
                      {p.reg_no}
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
                    <td className="py-3.5 px-4 font-mono caption-3 tabular-nums text-[var(--text-secondary)]">
                      {p.eventsAttended} / {p.eventsRegistered}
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
            <Link key={p.id} href={`/participants/${p.id}`} className="block group">
              <Card
                padding="sm"
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 group-hover:border-[var(--accent-border)] group-hover:bg-[var(--bg-surface-2)] club-transition active:scale-[0.995]"
              >
                <div className="min-w-0 space-y-1">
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
                        {p.year_of_study}
                      </span>
                    ) : null}
                  </div>
                  <p className="caption-5 text-[var(--text-muted)] tabular-nums">
                    Attended {p.eventsAttended} of {p.eventsRegistered} registered event(s)
                  </p>
                </div>

                <span className="inline-flex items-center gap-1.5 caption-3 text-[var(--accent-text)] shrink-0">
                  <span>View history</span>
                  <ArrowRight size={14} weight="bold" aria-hidden="true" />
                </span>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
