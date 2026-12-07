import * as React from "react";
import { Card } from "./Card";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

/** Muji-inspired open empty vessel explaining what belongs here and the next step. */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <Card className="flex flex-col items-center justify-center text-center py-14 px-6 space-y-3">
      {icon ? (
        <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-strong)] text-[var(--text-secondary)]">
          {icon}
        </div>
      ) : null}
      <div className="space-y-1 max-w-md">
        <h3 className="title-3 text-[var(--text-primary)]">{title}</h3>
        <p className="body-6 text-[var(--text-secondary)]">{description}</p>
      </div>
      {action ? <div className="pt-2">{action}</div> : null}
    </Card>
  );
}
