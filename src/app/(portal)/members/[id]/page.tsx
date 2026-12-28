import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import {
  ArrowLeft,
  EnvelopeSimple,
  GithubLogo,
  LinkedinLogo,
} from "@phosphor-icons/react/ssr";
import { requireActiveMember } from "@/lib/auth/session";
import { getServerBackendContext } from "@/lib/aws/server";
import { getMemberVolunteeringStatsMap } from "@/lib/data/club-queries";
import { formatDisplayDate } from "@/lib/utils/format";
import type { MemberRecord } from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { MemberAvatar } from "@/components/shared/MemberAvatar";
import { isSuperAdmin, isSuperiorOrAbove } from "@/lib/auth/roles";
import {
  captureRequestAuditMeta,
  logActivity,
} from "@/lib/audit/log-activity";

export const dynamic = "force-dynamic";

export default async function MemberProfileViewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().trim().min(1).max(128).safeParse(id).success) {
    notFound();
  }

  const currentMember = await requireActiveMember();
  const { client: supabase } = await getServerBackendContext();

  const { data: profile } = await supabase
    .from("members")
    .select("*")
    .eq("id", id)
    .maybeSingle<MemberRecord>();

  if (
    !profile ||
    (profile.role === "super_admin" && !isSuperAdmin(currentMember.role)) ||
    (!profile.is_active && !isSuperiorOrAbove(currentMember.role))
  ) {
    notFound();
  }

  const isSelf = profile.id === currentMember.id;
  if (!isSelf) {
    const requestMeta = await captureRequestAuditMeta();
    after(() =>
      logActivity({
        supabase,
        actor: currentMember,
        action: "profile.viewed",
        targetType: "member",
        targetId: profile.id,
        targetLabel: profile.full_name,
        metadata: {
          target_role: profile.role,
          target_department: profile.department,
        },
        dedupeWindowSeconds: 60,
        requestMeta,
      })
    );
  }

  const displayName = profile.full_name.trim() || profile.email;
  const volunteeringMap = await getMemberVolunteeringStatsMap(supabase, [profile.id]);
  const volunteering = volunteeringMap.get(profile.id) ?? null;

  return (
    <div className="av-enter max-w-3xl space-y-6">
      <Link
        href="/members"
        className="inline-flex items-center gap-1.5 caption-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition"
      >
        <ArrowLeft size={16} weight="bold" aria-hidden="true" />
        <span>Back to members</span>
      </Link>

      <Card className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <MemberAvatar
              memberId={profile.id}
              fullName={profile.full_name}
              email={profile.email}
              hasPhoto={Boolean(profile.photo_path)}
              photoPath={profile.photo_path}
              size="lg"
            />
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="heading-4 text-[var(--text-primary)]">
                  {displayName}
                </h1>
                <Badge tone={profile.role !== "member" ? "accent" : "neutral"}>
                  {profile.role === "super_admin"
                    ? "Super Admin"
                    : profile.role === "superior"
                      ? "Superior"
                      : "Member"}
                </Badge>
              </div>
              <p className="body-6 text-[var(--text-secondary)] flex items-center gap-1.5">
                <EnvelopeSimple size={16} weight="bold" aria-hidden="true" />
                <span>{profile.email}</span>
              </p>
              <p className="caption-2 text-[var(--text-muted)]">
                {profile.department || "Department not set"}
                {profile.year_of_study ? ` · ${profile.year_of_study}` : ""}
              </p>
            </div>
          </div>

          {isSelf ? (
            <Link
              href="/profile"
              className="inline-flex items-center justify-center px-3.5 py-2 min-h-[40px] button-md rounded-lg bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] club-transition shrink-0"
            >
              Edit my profile
            </Link>
          ) : null}
        </div>

        <div className="space-y-2 pt-4 border-t border-[var(--border-subtle)]">
          <h2 className="title-4 text-[var(--text-primary)]">About</h2>
          <p className="body-6 text-[var(--text-secondary)] whitespace-pre-line">
            {profile.about || "No bio added yet."}
          </p>
        </div>

        <div className="space-y-2">
          <h2 className="title-4 text-[var(--text-primary)]">Skills</h2>
          {profile.skills.length === 0 ? (
            <p className="body-6 text-[var(--text-muted)]">No skills listed yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {profile.skills.map((skill) => (
                <Badge key={skill} tone="neutral">
                  {skill}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {(profile.github_url || profile.linkedin_url) ? (
          <div className="flex flex-wrap gap-3 pt-4 border-t border-[var(--border-subtle)]">
            {profile.github_url ? (
              <a
                href={profile.github_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] button-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] club-transition"
              >
                <GithubLogo size={18} weight="bold" aria-hidden="true" />
                <span>GitHub</span>
              </a>
            ) : null}
            {profile.linkedin_url ? (
              <a
                href={profile.linkedin_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] button-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] club-transition"
              >
                <LinkedinLogo size={18} weight="bold" aria-hidden="true" />
                <span>LinkedIn</span>
              </a>
            ) : null}
          </div>
        ) : null}
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="title-4 text-[var(--text-primary)]">
            Events Volunteered
          </h2>
          <Badge tone={volunteering?.volunteeredCount ? "success" : "neutral"}>
            Volunteered in {volunteering?.volunteeredCount ?? 0} event(s)
          </Badge>
        </div>

        {!volunteering || volunteering.events.length === 0 ? (
          <p className="body-6 text-[var(--text-muted)]">
            No volunteered events recorded yet.
          </p>
        ) : (
          <div className="space-y-2">
            {volunteering.events.map((item) => (
              <Link
                key={item.eventId}
                href={`/events/${item.eventId}`}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] hover:border-[var(--border-strong)] club-transition"
              >
                <div className="min-w-0">
                  <p className="body-5 text-[var(--text-primary)] truncate">
                    {item.eventName}
                  </p>
                  <p className="caption-5 text-[var(--text-muted)]">
                    {formatDisplayDate(item.eventDate)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.roles.map((roleLabel) => (
                    <Badge key={roleLabel} tone="accent">
                      {roleLabel}
                    </Badge>
                  ))}
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
