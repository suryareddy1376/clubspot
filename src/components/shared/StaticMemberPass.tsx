import * as React from "react";

/**
 * Small static CSS-only member pass for /profile.
 * No WebGPU, no pointer tilt, no floating chips, zero animation overhead.
 */
export function StaticMemberPass({
  name,
  roleLabel,
  department,
  email,
}: {
  name: string;
  roleLabel: string;
  department?: string | null;
  email: string;
}) {
  return (
    <div
      style={{
        background:
          "linear-gradient(135deg, #9a3412 0%, #c2410c 42%, #ea580c 78%, #f97316 100%)",
        boxShadow: "var(--shadow-card)",
      }}
      className="relative w-full max-w-[360px] overflow-hidden rounded-2xl border border-white/30 p-5 text-white"
      aria-label="Member pass card"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#7c2d12]/45 via-transparent to-white/10"
      />
      <div className="relative z-10 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/20 border border-white/35">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 256 256"
                width="18"
                height="18"
                aria-hidden="true"
              >
                <path
                  fill="#FFFFFF"
                  d="M 52 28 H 94 A 24 24 0 0 1 118 52 V 112 A 6 6 0 0 1 112 118 H 52 A 24 24 0 0 1 28 94 V 52 A 24 24 0 0 1 52 28 Z"
                />
                <path
                  fill="#FFFFFF"
                  d="M 52 138 H 112 A 6 6 0 0 1 118 144 V 204 A 24 24 0 0 1 94 228 H 52 A 24 24 0 0 1 28 204 V 162 A 24 24 0 0 1 52 138 Z"
                />
                <path
                  fill="#FFFFFF"
                  d="M 144 138 H 204 A 24 24 0 0 1 228 162 V 204 A 24 24 0 0 1 204 228 H 162 A 24 24 0 0 1 138 204 V 144 A 6 6 0 0 1 144 138 Z"
                />
                <circle cx="183" cy="73" r="46" fill="#FFEDD5" />
              </svg>
            </span>
            <div className="leading-tight min-w-0">
              <p className="font-bold text-sm tracking-[-0.01em] text-white">
                ClubSpot
              </p>
              <p className="text-[9px] uppercase tracking-[0.08em] text-white/85 whitespace-nowrap">
                AWS Builder Group
              </p>
            </div>
          </div>

          <span className="shrink-0 rounded-full border border-white/35 bg-white/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-white">
            {roleLabel}
          </span>
        </div>

        <div className="space-y-0.5 min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/80">
            Pass Holder
          </p>
          <p className="truncate text-lg font-bold tracking-[-0.02em] text-white">
            {name}
          </p>
          <p className="truncate text-xs text-white/85">{email}</p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/25 pt-2.5 text-xs">
          <span className="truncate text-white/90 font-medium">
            {department || "AWS Student Builder Group at KARE"}
          </span>
          <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.08em] text-white/80">
            Active
          </span>
        </div>
      </div>
    </div>
  );
}
