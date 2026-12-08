import Link from "next/link";
import { requireActiveMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getMemberAttendanceStatsMap,
  listClubMembers,
} from "@/lib/data/club-queries";
import { MembersDirectoryClient } from "@/components/members/MembersDirectoryClient";
import { isSuperiorOrAbove } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

export default async function MembersDirectoryPage() {
  const currentMember = await requireActiveMember();
  const supabase = await createSupabaseServerClient();
  const members = await listClubMembers(
    supabase,
    false,
    currentMember.role,
    currentMember.id
  );
  const statsMap = await getMemberAttendanceStatsMap(
    supabase,
    members.map((m) => m.email)
  );

  const entries = members.map((member) => ({
    member,
    attendance: statsMap.get(member.email.trim().toLowerCase()) ?? null,
  }));

  return (
    <div className="av-enter space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div className="space-y-1.5">
          <p className="kicker-index">People</p>
          <h1 className="heading-3 text-[var(--text-primary)]">
            Club Members
          </h1>
          <p className="body-6 text-[var(--text-secondary)]">
            View member roles, departments, skills, and event attendance across the club.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isSuperiorOrAbove(currentMember.role) ? (
            <Link
              href="/admin/members"
              className="inline-flex items-center justify-center px-3.5 py-2 min-h-[40px] button-md rounded-lg bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] club-transition shrink-0"
            >
              Add / Manage permissions
            </Link>
          ) : null}
          <Link
            href="/profile"
            className="inline-flex items-center justify-center px-3.5 py-2 min-h-[40px] button-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] club-transition shrink-0"
          >
            Edit my profile
          </Link>
        </div>
      </div>

      <MembersDirectoryClient
        entries={entries}
        currentMemberId={currentMember.id}
      />
    </div>
  );
}
