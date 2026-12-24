import { requireActiveMember } from "@/lib/auth/session";
import { getServerBackendContext } from "@/lib/aws/server";
import { listEventsWithCounts } from "@/lib/data/club-queries";
import { EventsListClient } from "@/components/events/EventsListClient";

export const dynamic = "force-dynamic";

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const member = await requireActiveMember();
  const { client: supabase } = await getServerBackendContext();
  const events = await listEventsWithCounts(supabase);
  const params = await searchParams;

  return (
    <EventsListClient
      initialEvents={events}
      role={member.role}
      forbiddenNotice={params.error === "forbidden"}
    />
  );
}
