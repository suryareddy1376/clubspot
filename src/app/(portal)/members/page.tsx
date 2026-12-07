import Link from "next/link";
import { GithubLogo, LinkedinLogo, UsersThree } from "@phosphor-icons/react/ssr";
import { requireActiveMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listClubMembers } from "@/lib/data/club-queries";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { MemberAvatar } from "@/components/shared/MemberAvatar";

export const dynamic = "force-dynamic";

export default async function MembersDirectoryPage() {
  const currentMember = await requireActiveMember();
  const supabase = await createSupabaseServerClient();
  const members = await listClubMembers(supabase, false);

  return (
    <div className="av-enter space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div className="space-y-1.5">
          <p className="kicker-index">People</p>
          <h1 className="heading-3 text-[var(--text-primary)]">
            Club Members
          </h1>
          <p className="body-6 text-[var(--text-secondary)]">
            View member roles, departments, skills, and contact links across the club.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {currentMember.role === "superior" ? (
            <Link
              href="/admin/members"
              className="inline-flex items-center justify-center px-3.5 py-2 min-h-[40px] button-md rounded-lg bg-[var(--accent-cta)] text-white border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] club-transition shrink-0"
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

      {members.length === 0 ? (
        <EmptyState
          icon={<UsersThree size={24} weight="bold" aria-hidden="true" />}
          title="No active members found"
          description="Club members created by superiors will appear in this directory."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {members.map((m) => {
            const displayName = m.full_name.trim() || m.email;
            const isSelf = m.id === currentMember.id;

            return (
              <Card
                key={m.id}
                className="flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] club-transition"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar
                        memberId={m.id}
                        fullName={m.full_name}
                        email={m.email}
                        hasPhoto={Boolean(m.photo_path)}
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
                    <Badge tone={m.role === "superior" ? "accent" : "neutral"}>
                      {m.role === "superior" ? "Superior" : "Member"}
                    </Badge>
                  </div>

                  {m.about ? (
                    <p className="body-6 text-[var(--text-secondary)] line-clamp-2">
                      {m.about}
                    </p>
                  ) : null}

                  {m.skills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {m.skills.slice(0, 5).map((skill) => (
                        <span
                          key={skill}
                          className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] caption-4 text-[var(--text-secondary)]"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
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
