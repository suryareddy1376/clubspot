"use client";

import * as React from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <Card className="w-full max-w-md space-y-4">
        <p className="caption-3 uppercase tracking-wider text-[var(--danger-text)]">
          Unexpected Error
        </p>
        <h1 className="heading-5 text-[var(--text-primary)]">
          Something stopped working
        </h1>
        <p className="body-6 text-[var(--text-secondary)]">
          {error.message || "We could not complete your request. Try again or return to Events."}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button variant="primary" onClick={reset}>
            Try again
          </Button>
          <Link
            href="/events"
            className="inline-flex items-center justify-center px-3.5 py-2 min-h-[40px] button-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] club-transition"
          >
            Back to Events
          </Link>
        </div>
      </Card>
    </main>
  );
}
