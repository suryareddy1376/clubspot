import * as React from "react";

interface FieldWrapperProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}

/** Accessible labeled form field wrapper with inline hint and error output. */
export function FieldWrapper({
  id,
  label,
  hint,
  error,
  required,
  children,
}: FieldWrapperProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="title-4 text-[var(--text-primary)]">
        {label}
        {required ? (
          <span className="ml-1 text-[var(--danger-text)]" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="caption-5 text-[var(--text-muted)]">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="caption-4 text-[var(--danger-text)]"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

const BASE_CONTROL_CLASSES =
  "w-full min-h-[44px] px-3.5 py-2 rounded-xl border bg-[var(--bg-elevated)] text-[var(--text-primary)] text-base lg:text-sm placeholder:text-[var(--text-muted)] club-transition disabled:bg-[var(--bg-subtle)] disabled:opacity-55";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ hasError = false, className = "", ...props }, ref) => (
    <input
      ref={ref}
      aria-invalid={hasError || undefined}
      className={[
        BASE_CONTROL_CLASSES,
        hasError
          ? "border-[var(--danger-text)]"
          : "border-[var(--border-strong)] hover:border-[var(--border-highlight)] focus:border-[var(--accent-primary)]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  )
);
Input.displayName = "Input";

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ hasError = false, className = "", children, ...props }, ref) => (
    <select
      ref={ref}
      aria-invalid={hasError || undefined}
      className={[
        BASE_CONTROL_CLASSES,
        hasError
          ? "border-[var(--danger-text)]"
          : "border-[var(--border-strong)] hover:border-[var(--border-highlight)] focus:border-[var(--accent-primary)]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = "Select";

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ hasError = false, className = "", ...props }, ref) => (
    <textarea
      ref={ref}
      aria-invalid={hasError || undefined}
      className={[
        BASE_CONTROL_CLASSES,
        "min-h-[96px] py-2.5",
        hasError
          ? "border-[var(--danger-text)]"
          : "border-[var(--border-strong)] hover:border-[var(--border-highlight)] focus:border-[var(--accent-primary)]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";
