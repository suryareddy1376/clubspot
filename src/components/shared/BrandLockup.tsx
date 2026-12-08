import Link from "next/link";
import { BrandMark } from "@/components/shared/BrandMark";

interface BrandLockupProps {
  compact?: boolean;
  href?: string;
  className?: string;
}

export function BrandLockup({
  href = "/",
  className = "",
}: BrandLockupProps) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}
      aria-label="ClubSpot by AWS Group"
    >
      <span className="w-8 h-8 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] flex items-center justify-center shrink-0">
        <BrandMark size={20} />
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
