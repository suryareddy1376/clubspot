import Link from "next/link";
import { BrandMark } from "@/components/shared/BrandMark";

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
      className={`inline-flex items-center gap-2.5 min-w-0 shrink-0 ${className}`}
      aria-label="ClubSpot by AWS Student Builder Group at KARE"
    >
      <span className="w-9 h-9 rounded-lg border border-[var(--border-strong)] bg-white flex items-center justify-center shrink-0 overflow-hidden p-0.5 shadow-sm">
        <BrandMark size={30} className="w-full h-full" />
      </span>
      <span className="flex flex-col justify-center leading-none min-w-0">
        <span className="font-display text-[15px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] leading-none">
          ClubSpot
        </span>
        <span
          className={[
            "mt-1 font-sans text-[10px] font-medium tracking-[0.02em] text-[var(--text-muted)] leading-none truncate",
            compact ? "max-w-[165px] sm:max-w-none" : "max-w-[220px] sm:max-w-none",
          ].join(" ")}
        >
          <span className="sm:hidden">by AWS SBG at KARE</span>
          <span className="hidden sm:inline">by AWS Student Builder Group at KARE</span>
        </span>
      </span>
    </Link>
  );
}
