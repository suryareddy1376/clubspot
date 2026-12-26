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
  1: "bg-[var(--bg-elevated)] border-[var(--border-subtle)] shadow-[var(--shadow-card)]",
  2: "bg-[var(--bg-surface)] border-[var(--border-subtle)] shadow-[var(--shadow-soft)]",
  3: "bg-[var(--bg-elevated)] border-[var(--border-strong)] shadow-[var(--shadow-card)]",
} as const;

/** Calm 16px rounded card using warm hairline borders and subtle soft shadows. */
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
