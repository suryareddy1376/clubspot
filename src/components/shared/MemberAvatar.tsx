import * as React from "react";

function getInitials(fullName: string, email: string): string {
  const source = fullName.trim() || email;
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function MemberAvatar({
  memberId,
  fullName,
  email,
  hasPhoto,
  photoPath,
  size = "md",
}: {
  memberId: string;
  fullName: string;
  email: string;
  hasPhoto: boolean;
  photoPath?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass =
    size === "lg"
      ? "w-20 h-20 text-xl rounded-2xl"
      : size === "sm"
      ? "w-9 h-9 text-xs rounded-lg"
      : "w-12 h-12 text-sm rounded-xl";

  const sizePx = size === "lg" ? 80 : size === "sm" ? 36 : 48;

  const initials = getInitials(fullName, email);

  if (hasPhoto) {
    const src = photoPath
      ? `/api/members/${memberId}/photo?v=${encodeURIComponent(photoPath)}`
      : `/api/members/${memberId}/photo`;
    return (
      <div
        className={[
          sizeClass,
          "relative overflow-hidden border border-[var(--border-strong)] bg-[var(--accent-surface)] text-[var(--accent-text)] shrink-0",
        ].join(" ")}
      >
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center font-semibold select-none"
        >
          {initials}
        </span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={`${fullName.trim() || email} profile photo`}
          width={sizePx}
          height={sizePx}
          loading="lazy"
          decoding="async"
          className="relative h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={[
        sizeClass,
        "flex items-center justify-center font-semibold bg-[var(--accent-surface)] text-[var(--accent-text)] border border-[var(--accent-border)] shrink-0",
      ].join(" ")}
    >
      {initials}
    </div>
  );
}
