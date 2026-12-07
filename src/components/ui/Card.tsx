import * as React from "react";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg";
  surface?: 1 | 2 | 3;
}

const PADDING_MAP = {
  none: "",
  sm: "p-3.5 sm:p-4",
  md: "p-4 sm:p-6",
  lg: "p-5 sm:p-8",
} as const;

const SURFACE_MAP = {
  1: "bg-[var(--bg-surface)] border-[var(--border-subtle)]",
  2: "bg-[var(--bg-surface-2)] border-[var(--border-subtle)]",
  3: "bg-[var(--bg-elevated)] border-[var(--border-strong)]",
} as const;

/** Stepped Linear surface card relying on hairline borders rather than drop shadows. */
export function Card({
  padding = "md",
  surface = 1,
  className = "",
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={[
        "border rounded-2xl",
        SURFACE_MAP[surface],
        PADDING_MAP[padding],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </div>
  );
}
