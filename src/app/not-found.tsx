import Link from "next/link";
import { Card } from "@/components/ui/Card";

export default function NotFoundPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <Card className="w-full max-w-md text-center space-y-4">
        <p className="kicker-index">404 Not Found</p>
        <h1 className="heading-5 text-[var(--text-primary)]">
          Page not available
        </h1>
        <p className="body-6 text-[var(--text-secondary)]">
          The page you requested does not exist or may have moved.
        </p>
        <div className="pt-2 flex justify-center">
          <Link
            href="/events"
            className="inline-flex items-center justify-center px-3.5 py-2 min-h-[40px] button-md rounded-lg bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] club-transition"
          >
            Return to ClubSpot
          </Link>
        </div>
      </Card>
    </main>
  );
}
