"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Camera,
  Check,
  Plus,
  Trash,
  X,
} from "@phosphor-icons/react";
import type { MemberRecord } from "@/lib/types/database";
import type { MemberVolunteeringStats } from "@/lib/data/club-queries";
import {
  CANONICAL_DEPARTMENTS,
  normalizeDepartment,
} from "@/lib/domain/departments";
import {
  MAX_PROFILE_PHOTO_BYTES,
  memberProfileUpdateSchema,
  normalizeRegNo,
} from "@/lib/validation/schemas";
import { ChangePasswordCard } from "@/components/profile/ChangePasswordCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  FieldWrapper,
  Input,
  Select,
  Textarea,
} from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { MemberAvatar } from "@/components/shared/MemberAvatar";
import { HolographicMemberPass } from "@/components/home/HolographicMemberPass";
import "@/components/home/home.css";
import { formatDisplayDate } from "@/lib/utils/format";

function extractRegNoFromEmail(email: string): string | null {
  const match = email.trim().match(/^(\d{6,})@klu\.ac\.in$/i);
  return match?.[1] ? normalizeRegNo(match[1]) : null;
}

export function ProfileEditorClient({
  initialMember,
  volunteering = null,
}: {
  initialMember: MemberRecord;
  volunteering?: MemberVolunteeringStats | null;
}) {
  const router = useRouter();
  const [member, setMember] = React.useState(initialMember);
  const [fullName, setFullName] = React.useState(initialMember.full_name);
  const [department, setDepartment] = React.useState(initialMember.department);
  const [yearOfStudy, setYearOfStudy] = React.useState(
    initialMember.year_of_study
  );
  const [about, setAbout] = React.useState(initialMember.about);
  const [skills, setSkills] = React.useState<string[]>(initialMember.skills);
  const [skillInput, setSkillInput] = React.useState("");
  const [githubUrl, setGithubUrl] = React.useState(
    initialMember.github_url ?? ""
  );
  const [linkedinUrl, setLinkedinUrl] = React.useState(
    initialMember.linkedin_url ?? ""
  );
  const [photoVersion, setPhotoVersion] = React.useState(0);

  React.useEffect(() => {
    setMember(initialMember);
    setFullName(initialMember.full_name);
    setDepartment(initialMember.department);
    setYearOfStudy(initialMember.year_of_study);
    setAbout(initialMember.about);
    setSkills(initialMember.skills);
    setGithubUrl(initialMember.github_url ?? "");
    setLinkedinUrl(initialMember.linkedin_url ?? "");
  }, [initialMember]);

  const [saving, setSaving] = React.useState(false);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const [openingEventId, setOpeningEventId] = React.useState<string | null>(null);
  const [mobileTab, setMobileTab] = React.useState<"profile" | "pass" | "security">(
    "profile"
  );
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {}
  );
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  function addSkill() {
    const clean = skillInput.trim();
    if (!clean) return;
    if (skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkillInput("");
      return;
    }
    if (skills.length >= 25) {
      setFeedback({
        tone: "danger",
        message: "You can add up to 25 skills.",
      });
      return;
    }
    setSkills((prev) => [...prev, clean]);
    setSkillInput("");
  }

  function removeSkill(target: string) {
    setSkills((prev) => prev.filter((s) => s !== target));
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);

    if (file.size > MAX_PROFILE_PHOTO_BYTES) {
      setFeedback({
        tone: "danger",
        message: "Upload failed. Profile photo must be 2 MB or smaller.",
      });
      e.target.value = "";
      return;
    }

    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append("photo", file);
      const res = await fetch("/api/profile/photo", {
        method: "POST",
        body: formData,
      });
      const payload = (await res.json()) as {
        error?: string;
        photo_path?: string;
      };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Photo upload failed.",
        });
        return;
      }
      setMember((prev) => ({
        ...prev,
        photo_path: payload.photo_path ?? prev.photo_path,
      }));
      setPhotoVersion((v) => v + 1);
      setFeedback({ tone: "success", message: "Profile photo updated." });
      router.refresh();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while uploading photo.",
      });
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
    }
  }

  async function handleRemovePhoto() {
    setUploadingPhoto(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/profile/photo", { method: "DELETE" });
      if (!res.ok) {
        setFeedback({ tone: "danger", message: "Could not remove photo." });
        return;
      }
      setMember((prev) => ({ ...prev, photo_path: null }));
      setFeedback({ tone: "success", message: "Profile photo removed." });
      router.refresh();
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setFieldErrors({});

    const candidate = {
      full_name: fullName,
      department,
      year_of_study: yearOfStudy,
      about,
      skills,
      github_url: githubUrl,
      linkedin_url: linkedinUrl,
    };

    const parsed = memberProfileUpdateSchema.safeParse(candidate);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json()) as {
        error?: string;
        member?: MemberRecord;
      };

      if (!res.ok || !payload.member) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to update profile.",
        });
        return;
      }

      setMember(payload.member);
      setFeedback({ tone: "success", message: "Your profile has been saved." });
      router.refresh();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while saving profile.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="av-enter w-full min-w-0 space-y-4 sm:space-y-6">
      <div className="space-y-1 pb-4 sm:pb-6 border-b border-[var(--border-subtle)]">
        <h1 className="heading-3 text-[var(--text-primary)]">My Profile</h1>
        <p className="body-6 text-[var(--text-secondary)]">
          Manage your club identity, skills, links, and account security.
        </p>
      </div>

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_420px] gap-4 sm:gap-6 items-start">
        {/* Main column: identity, mobile tab bar, editable profile, password */}
        <div className="min-w-0 space-y-4 sm:space-y-6">
          {/* Compact identity & photo card (always visible on mobile & desktop) */}
          <Card padding="none" className="p-4 sm:p-6 space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <div key={photoVersion} className="shrink-0">
                  <MemberAvatar
                    memberId={member.id}
                    fullName={fullName}
                    email={member.email}
                    hasPhoto={Boolean(member.photo_path)}
                    photoPath={member.photo_path}
                    size="lg"
                  />
                </div>
                <div className="min-w-0 space-y-0.5 sm:space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="title-2 text-[var(--text-primary)] truncate">
                      {fullName.trim() || member.email}
                    </p>
                    <Badge tone={member.role !== "member" ? "accent" : "neutral"}>
                      {member.role === "super_admin"
                        ? "Super Admin"
                        : member.role === "superior"
                          ? "Superior"
                          : "Member"}
                    </Badge>
                  </div>
                  <p className="body-6 text-[var(--text-secondary)] truncate">
                    {member.email}
                  </p>
                  <p className="caption-5 text-[var(--text-muted)]">
                    JPG, PNG, or WebP up to 2 MB.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 shrink-0">
                <label
                  aria-disabled={uploadingPhoto || undefined}
                  className={[
                    "inline-flex flex-1 sm:flex-none items-center justify-center gap-2 px-4 py-2 min-h-[44px] button-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-soft)] hover:bg-[var(--bg-subtle)] hover:border-[var(--border-highlight)] club-transition select-none",
                    uploadingPhoto
                      ? "opacity-70 cursor-wait pointer-events-none"
                      : "cursor-pointer active:scale-95",
                  ].join(" ")}
                >
                  {uploadingPhoto ? (
                    <span className="club-spinner !w-4 !h-4" aria-hidden="true" />
                  ) : (
                    <Camera size={16} weight="bold" aria-hidden="true" />
                  )}
                  <span>{uploadingPhoto ? "Uploading..." : "Change photo"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingPhoto}
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </label>

                {member.photo_path ? (
                  <Button
                    variant="danger"
                    size="md"
                    disabled={uploadingPhoto}
                    onClick={handleRemovePhoto}
                  >
                    <Trash size={16} weight="bold" aria-hidden="true" />
                    <span>Remove</span>
                  </Button>
                ) : null}
              </div>
            </div>
          </Card>

          {/* Mobile/tablet segmented tabs to keep /profile compact and scannable */}
          <div
            role="tablist"
            aria-label="Profile sections"
            className="lg:hidden grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-1"
          >
            {(
              [
                { id: "profile", label: "Profile" },
                { id: "pass", label: "Pass & Events" },
                { id: "security", label: "Security" },
              ] as const
            ).map((tab) => {
              const active = mobileTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMobileTab(tab.id)}
                  className={[
                    "min-h-[44px] rounded-lg px-2 text-xs sm:text-sm font-medium whitespace-nowrap club-transition cursor-pointer",
                    active
                      ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-soft)]"
                      : "text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Editable Profile Form */}
          <div className={mobileTab === "profile" ? "block" : "hidden lg:block"}>
            <Card padding="none" className="p-4 sm:p-6">
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <FieldWrapper
                  id="prof-name"
                  label="Full name"
                  error={fieldErrors.full_name}
                  required
                >
                  <Input
                    id="prof-name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    hasError={Boolean(fieldErrors.full_name)}
                    required
                  />
                </FieldWrapper>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FieldWrapper
                    id="prof-dept"
                    label="Department"
                    error={fieldErrors.department}
                  >
                    <Select
                      id="prof-dept"
                      value={normalizeDepartment(department)}
                      onChange={(e) => setDepartment(e.target.value)}
                      hasError={Boolean(fieldErrors.department)}
                    >
                      <option value="">Select department…</option>
                      {CANONICAL_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                      {department &&
                      !CANONICAL_DEPARTMENTS.includes(
                        normalizeDepartment(department) as (typeof CANONICAL_DEPARTMENTS)[number]
                      ) ? (
                        <option value={department}>{department}</option>
                      ) : null}
                    </Select>
                  </FieldWrapper>

                  <FieldWrapper
                    id="prof-year"
                    label="Year of study"
                    error={fieldErrors.year_of_study}
                  >
                    <Input
                      id="prof-year"
                      value={yearOfStudy}
                      onChange={(e) => setYearOfStudy(e.target.value)}
                      placeholder="3rd Year"
                      hasError={Boolean(fieldErrors.year_of_study)}
                    />
                  </FieldWrapper>
                </div>

                <FieldWrapper
                  id="prof-about"
                  label="About"
                  error={fieldErrors.about}
                >
                  <Textarea
                    id="prof-about"
                    value={about}
                    onChange={(e) => setAbout(e.target.value)}
                    placeholder="Share your role in the club and technical interests"
                    hasError={Boolean(fieldErrors.about)}
                  />
                </FieldWrapper>

                <div className="space-y-2">
                  <label htmlFor="prof-skill-input" className="title-4 text-[var(--text-primary)] block">
                    Skills
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="prof-skill-input"
                      className="min-w-0 flex-1"
                      value={skillInput}
                      onChange={(e) => setSkillInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addSkill();
                        }
                      }}
                      placeholder="Add a skill (for example React or Event Operations)"
                    />
                    <Button variant="secondary" className="shrink-0" onClick={addSkill}>
                      <Plus size={16} weight="bold" aria-hidden="true" />
                      <span>Add</span>
                    </Button>
                  </div>
                  {skills.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {skills.map((skill) => (
                        <span
                          key={skill}
                          className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 min-h-[34px] rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface-2)] caption-4 text-[var(--text-primary)]"
                        >
                          <span>{skill}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${skill}`}
                            onClick={() => removeSkill(skill)}
                            className="cursor-pointer inline-flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-bg)] active:scale-90 transition-transform duration-100"
                          >
                            <X size={12} weight="bold" aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FieldWrapper
                    id="prof-github"
                    label="GitHub link"
                    error={fieldErrors.github_url}
                  >
                    <Input
                      id="prof-github"
                      type="url"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/username"
                      hasError={Boolean(fieldErrors.github_url)}
                    />
                  </FieldWrapper>

                  <FieldWrapper
                    id="prof-linkedin"
                    label="LinkedIn link"
                    error={fieldErrors.linkedin_url}
                  >
                    <Input
                      id="prof-linkedin"
                      type="url"
                      value={linkedinUrl}
                      onChange={(e) => setLinkedinUrl(e.target.value)}
                      placeholder="https://linkedin.com/in/username"
                      hasError={Boolean(fieldErrors.linkedin_url)}
                    />
                  </FieldWrapper>
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="touch"
                    loading={saving}
                    className="w-full sm:w-auto"
                  >
                    <Check size={18} weight="bold" aria-hidden="true" />
                    <span>{saving ? "Saving..." : "Save profile"}</span>
                  </Button>
                </div>
              </form>
            </Card>
          </div>

          {/* Password / Security */}
          <div className={mobileTab === "security" ? "block" : "hidden lg:block"}>
            <ChangePasswordCard />
          </div>
        </div>

        {/* Side column: live digital member pass & volunteering history */}
        <aside
          className={[
            "min-w-0 space-y-4 sm:space-y-6 lg:sticky lg:top-20",
            mobileTab === "pass" ? "block" : "hidden lg:block",
          ].join(" ")}
        >
          <HolographicMemberPass
            name={fullName.trim() || member.email}
            regNo={extractRegNoFromEmail(member.email) || "992XXXXXXXX"}
          />

          <Card padding="none" className="p-4 sm:p-6 space-y-4">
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
                    aria-busy={openingEventId === item.eventId ? true : undefined}
                    onClick={() => setOpeningEventId(item.eventId)}
                    className="cursor-pointer flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3.5 py-2.5 min-h-[52px] hover:border-[var(--border-strong)] active:scale-[0.99] club-transition"
                  >
                    <div className="min-w-0">
                      <p className="body-5 truncate text-[var(--text-primary)]">
                        {item.eventName}
                      </p>
                      <p className="caption-5 text-[var(--text-muted)]">
                        {formatDisplayDate(item.eventDate)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {openingEventId === item.eventId ? (
                        <span className="club-spinner !w-4 !h-4 text-[var(--accent-text)]" aria-hidden="true" />
                      ) : null}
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
        </aside>
      </div>
    </div>
  );
}
