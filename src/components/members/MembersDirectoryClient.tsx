"use client";

import * as React from "react";
import Link from "next/link";
import {
  GithubLogo,
  LinkedinLogo,
  MagnifyingGlass,
  UsersThree,
} from "@phosphor-icons/react";
import type { MemberRecord, MemberRole } from "@/lib/types/database";
import type { MemberVolunteeringStats } from "@/lib/data/club-queries";
import { normalizeDepartment } from "@/lib/domain/departments";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormControls";
import { MemberAvatar } from "@/components/shared/MemberAvatar";

export interface MemberDirectoryEntry {
  member: MemberRecord;
  volunteering?: MemberVolunteeringStats | null;
}

export function MembersDirectoryClient({
  entries,
  currentMemberId,
}: {
  entries: MemberDirectoryEntry[];
  currentMemberId: string;
}) {
  const [query, setQuery] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<"all" | MemberRole>("all");
  const [deptFilter, setDeptFilter] = React.useState<string>("all");

  const departments = React.useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      const d = normalizeDepartment(e.member.department);
      if (d) set.add(d);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter(({ member }) => {
      if (roleFilter !== "all" && member.role !== roleFilter) return false;
      if (
        deptFilter !== "all" &&
        normalizeDepartment(member.department) !== deptFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        member.full_name.toLowerCase().includes(q) ||
        member.email.toLowerCase().includes(q) ||
        member.department.toLowerCase().includes(q) ||
        member.skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [entries, query, roleFilter, deptFilter]);

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={<UsersThree size={24} weight="bold" aria-hidden="true" />}
        title="No active members found"
        description="Club members created by superiors will appear in this directory."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <MagnifyingGlass
            size={17}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            autoComplete="off"
            name="directory-search"
            aria-label="Search club members by name, email, department, or skill"
            placeholder="Search by name, department, or skill..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10 rounded-xl bg-[var(--bg-surface)]"
          />
        </div>

        <Select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as "all" | MemberRole)}
          className="sm:w-40 bg-[var(--bg-surface)]"
        >
          <option value="all">All roles</option>
          <option value="superior">Superior</option>
          <option value="member">Member</option>
        </Select>

        {departments.length > 0 ? (
          <Select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="sm:w-44 bg-[var(--bg-surface)]"
          >
            <option value="all">All departments</option>
            {departments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </Select>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<MagnifyingGlass size={24} weight="bold" aria-hidden="true" />}
          title="No matching members"
          description="Try clearing your search or role/department filters."
        />
      ) : (
        <div className="grid grid-cols-1 auto-rows-fr gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(({ member: m, volunteering }) => {
            const displayName = m.full_name.trim() || m.email;
            const isSelf = m.id === currentMemberId;

            return (
              <Card
                key={m.id}
                className="h-full min-h-[250px] flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] club-transition"
              >
                <div className="flex flex-1 flex-col space-y-3">
                  <div className="flex min-h-[44px] items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar
                        memberId={m.id}
                        fullName={m.full_name}
                        email={m.email}
                        hasPhoto={Boolean(m.photo_path)}
                        photoPath={m.photo_path}
                      />
                      <div className="min-w-0">
                        <Link
                          href={`/members/${m.id}`}
                          className="title-3 text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline block truncate"
                        >
                          {displayName}
                        </Link>
                        <p className="caption-5 text-[var(--text-muted)] truncate">
                          {m.department || "Department not set"}
                          {m.year_of_study ? ` · ${m.year_of_study}` : ""}
                        </p>
                      </div>
                    </div>
                    <Badge
                      tone={m.role !== "member" ? "accent" : "neutral"}
                      className="shrink-0"
                    >
                      {m.role === "super_admin"
                        ? "Super Admin"
                        : m.role === "superior"
                          ? "Superior"
                          : "Member"}
                    </Badge>
                  </div>

                  <div className="flex min-h-[26px] items-center gap-2">
                    <Badge tone={volunteering?.volunteeredCount ? "success" : "neutral"}>
                      Volunteered in {volunteering?.volunteeredCount ?? 0} event(s)
                    </Badge>
                  </div>

                  <p className="body-6 h-[2.75rem] overflow-hidden text-[var(--text-secondary)] line-clamp-2">
                    {m.about || (
                      <span className="text-[var(--text-muted)]">
                        No bio added yet.
                      </span>
                    )}
                  </p>

                  <div className="flex h-[3.5rem] content-start flex-wrap items-center gap-1.5 overflow-hidden">
                    {m.skills.length > 0 ? (
                      <>
                        {m.skills.slice(0, 3).map((skill) => (
                          <span
                            key={skill}
                            className="max-w-[120px] truncate rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-0.5 caption-4 text-[var(--text-secondary)]"
                          >
                            {skill}
                          </span>
                        ))}
                        {m.skills.length > 3 ? (
                          <span className="rounded-md bg-[var(--bg-surface-2)] px-2 py-0.5 caption-4 text-[var(--text-muted)]">
                            +{m.skills.length - 3}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span className="caption-4 text-[var(--text-muted)]">
                        No skills listed
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-auto flex min-h-[42px] items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <div className="flex items-center gap-2">
                    {m.github_url ? (
                      <a
                        href={m.github_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${displayName} GitHub`}
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <GithubLogo size={18} weight="bold" aria-hidden="true" />
                      </a>
                    ) : null}
                    {m.linkedin_url ? (
                      <a
                        href={m.linkedin_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${displayName} LinkedIn`}
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <LinkedinLogo size={18} weight="bold" aria-hidden="true" />
                      </a>
                    ) : null}
                  </div>

                  <Link
                    href={isSelf ? "/profile" : `/members/${m.id}`}
                    className="caption-3 text-[var(--accent-text)] hover:underline"
                  >
                    {isSelf ? "Edit profile" : "View profile"}
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
