import Link from "next/link";

interface BrandLockupProps {
  compact?: boolean;
  href?: string;
  className?: string;
}

export function BrandLockup({
  compact = false,
  href = "/",
  className = "",
}: BrandLockupProps) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}
      aria-label="ClubSpot by AWS Group"
    >
      <span
        className={[
          "rounded-lg border flex items-center justify-center font-mono text-[var(--text-primary)] shrink-0",
          compact ? "w-8 h-8 text-[12px]" : "w-8 h-8 text-[13px]",
          "bg-[var(--accent-surface)] border-[var(--accent-border)]",
        ].join(" ")}
      >
        CS
      </span>
      <span className="flex flex-col justify-center leading-none">
        <span className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] leading-none">
          ClubSpot
        </span>
        <span className="mt-1 font-mono text-[10px] font-medium tracking-[0.04em] text-[var(--text-muted)] leading-none">
          by AWS Group
        </span>
      </span>
    </Link>
  );
}
