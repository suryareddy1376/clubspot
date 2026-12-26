import * as React from "react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "success";

export type ButtonSize = "sm" | "md" | "touch";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] border border-[var(--accent-cta)] shadow-[var(--shadow-cta)] hover:bg-[var(--accent-primary-hover)] active:translate-y-[1px]",
  secondary:
    "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-soft)] hover:bg-[var(--bg-subtle)] hover:border-[var(--border-highlight)]",
  ghost:
    "bg-transparent text-[var(--text-secondary)] border border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
  danger:
    "bg-[var(--danger-bg)] text-[var(--danger-text)] border border-[var(--danger-border)] hover:opacity-90",
  success:
    "bg-[var(--success-cta)] text-white border border-[var(--success-border)] shadow-[var(--shadow-soft)] hover:bg-[var(--success-cta-hover)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-3.5 py-2 min-h-[44px] sm:min-h-[40px] button-sm rounded-xl",
  md: "px-4 py-2 min-h-[44px] button-md rounded-xl",
  touch: "px-5 py-3 min-h-[48px] button-md rounded-xl",
};

/**
 * Tactile interactive button combining:
 * - Morph: smoothly collapses into a circular spinner while loading
 * - Squash & stretch + Anticipation on press
 * - Interruptible CSS transitions (dragging off releases cleanly)
 * - Fitts's law sizing & Von Restorff primary emphasis
 */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      loading = false,
      disabled,
      className = "",
      children,
      type = "button",
      ...props
    },
    ref
  ) => {
    const isDisabled = Boolean(disabled || loading);

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        data-loading={loading ? "true" : undefined}
        className={[
          "relative inline-flex items-center justify-center gap-2 whitespace-nowrap select-none motion-squash",
          variant === "primary" ? "motion-anticipate" : "",
          "disabled:opacity-55 disabled:pointer-events-none",
          loading ? "!rounded-full" : "",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      >
        {loading ? (
          <>
            <span className="club-spinner shrink-0" aria-hidden="true" />
            <span className="sr-only">{children}</span>
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);

Button.displayName = "Button";
