"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarCheck,
  ChartBar,
  Files,
  MagnifyingGlass,
  ShieldCheck,
  UserCircle,
  Users,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import type { MemberRole } from "@/lib/types/database";
import { isSuperAdmin, isSuperiorOrAbove } from "@/lib/auth/roles";

interface PaletteItem {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  group: "Navigate" | "Participant";
  icon: React.ReactNode;
}

interface ParticipantHit {
  id: string;
  reg_no: string;
  full_name: string;
  department: string;
}

function getNavigationCommands(role: MemberRole): PaletteItem[] {
  const shared: PaletteItem[] = [
    {
      id: "nav-events",
      label: "Events",
      subtitle: "Schedules, attendance desk, and event rosters",
      href: "/events",
      group: "Navigate",
      icon: <CalendarCheck size={16} weight="bold" aria-hidden="true" />,
    },
    {
      id: "nav-participants",
      label: "Participants",
      subtitle: "Look up students by registration number",
      href: "/participants",
      group: "Navigate",
      icon: <Users size={16} weight="bold" aria-hidden="true" />,
    },
    {
      id: "nav-members",
      label: "Members",
      subtitle: "Club volunteer directory and profiles",
      href: "/members",
      group: "Navigate",
      icon: <UsersThree size={16} weight="bold" aria-hidden="true" />,
    },
    {
      id: "nav-profile",
      label: "My Profile",
      subtitle: "Update your skills, links, and photo",
      href: "/profile",
      group: "Navigate",
      icon: <UserCircle size={16} weight="bold" aria-hidden="true" />,
    },
  ];

  if (isSuperiorOrAbove(role)) {
    return [
      {
        id: "nav-dashboard",
        label: "Dashboard",
        subtitle: "Overall club turnout, trends, and exports",
        href: "/dashboard",
        group: "Navigate",
        icon: <ChartBar size={16} weight="bold" aria-hidden="true" />,
      },
      ...shared,
      {
        id: "nav-files",
        label: "Files",
        subtitle: "Confidential AWS S3 Vault letters and spreadsheets",
        href: "/files",
        group: "Navigate",
        icon: <Files size={16} weight="bold" aria-hidden="true" />,
      },
      {
        id: "nav-accounts",
        label: "Accounts",
        subtitle: "Manage member logins and roles",
        href: "/admin/members",
        group: "Navigate",
        icon: <ShieldCheck size={16} weight="bold" aria-hidden="true" />,
      },
      ...(isSuperAdmin(role)
        ? [
            {
              id: "nav-activity",
              label: "Activity Log",
              subtitle: "Private audit trail of member and superior actions",
              href: "/admin/activity",
              group: "Navigate" as const,
              icon: <ShieldCheck size={16} weight="bold" aria-hidden="true" />,
            },
          ]
        : []),
    ];
  }

  return shared;
}

/** Linear-inspired Cmd+K / Ctrl+K command palette with live role-safe participant lookup. */
export function CommandPalette({
  open,
  role,
  onClose,
}: {
  open: boolean;
  role: MemberRole;
  onClose: () => void;
}) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState("");
  const [participantHits, setParticipantHits] = React.useState<ParticipantHit[]>([]);
  const [activeIndex, setActiveIndex] = React.useState(0);

  const navCommands = React.useMemo(() => getNavigationCommands(role), [role]);

  React.useEffect(() => {
    if (!open) {
      setQuery("");
      setParticipantHits([]);
      setActiveIndex(0);
      return;
    }
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setParticipantHits([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/participants?q=${encodeURIComponent(trimmed)}&limit=5`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const payload = (await res.json()) as {
          participants: ParticipantHit[];
        };
        setParticipantHits(payload.participants);
      } catch {
        setParticipantHits([]);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [open, query]);

  const items = React.useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const filteredNav = navCommands.filter(
      (cmd) =>
        !q ||
        cmd.label.toLowerCase().includes(q) ||
        cmd.subtitle.toLowerCase().includes(q)
    );
    const participantItems: PaletteItem[] = participantHits.map((p) => ({
      id: `pt-${p.id}`,
      label: `${p.reg_no} · ${p.full_name}`,
      subtitle: `${p.department} participant history`,
      href: `/participants/${p.id}`,
      group: "Participant",
      icon: <Users size={16} weight="bold" aria-hidden="true" />,
    }));
    return [...filteredNav, ...participantItems];
  }, [navCommands, participantHits, query]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [items.length]);

  function handleSelect(href: string) {
    onClose();
    router.push(href);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (items.length === 0 ? 0 : (prev + 1) % items.length));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        items.length === 0 ? 0 : (prev - 1 + items.length) % items.length
      );
      return;
    }
    if (event.key === "Enter" && items[activeIndex]) {
      event.preventDefault();
      handleSelect(items[activeIndex]!.href);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-[var(--backdrop-scrim)]"
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        style={{ boxShadow: "var(--shadow-menu)" }}
        className="av-enter w-full max-w-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-subtle)]">
          <MagnifyingGlass
            size={18}
            weight="bold"
            className="text-[var(--text-muted)] shrink-0"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a screen or search registration number..."
            aria-label="Command palette search"
            className="w-full min-h-[44px] bg-transparent text-[var(--text-primary)] body-6 placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <p className="py-8 text-center caption-2 text-[var(--text-muted)]">
              No matching views or participants found.
            </p>
          ) : (
            items.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(item.href)}
                  className={[
                    "w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left club-transition",
                    selected
                      ? "bg-[var(--accent-surface)] text-[var(--text-primary)] border border-[var(--accent-border)]"
                      : "text-[var(--text-secondary)] border border-transparent hover:bg-[var(--bg-subtle)]",
                  ].join(" ")}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={
                        selected
                          ? "text-[var(--accent-text)]"
                          : "text-[var(--text-muted)]"
                      }
                    >
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <p className="body-5 text-[var(--text-primary)] truncate">
                        {item.label}
                      </p>
                      <p className="caption-5 text-[var(--text-muted)] truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="caption-5 font-mono text-[var(--text-muted)]">
                      {item.group}
                    </span>
                    <ArrowRight
                      size={14}
                      weight="bold"
                      className={
                        selected ? "opacity-100 text-[var(--accent-text)]" : "opacity-0"
                      }
                      aria-hidden="true"
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between caption-5 text-[var(--text-muted)]">
          <span>Use arrow keys and Enter to jump</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
