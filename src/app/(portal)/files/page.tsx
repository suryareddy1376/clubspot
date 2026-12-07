import { requireActiveSuperior } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listConfidentialFiles } from "@/lib/data/club-queries";
import {
  isGoogleDriveConfigured,
  isGoogleOAuthClientConfigured,
} from "@/lib/env";
import type { EventRecord } from "@/lib/types/database";
import { ConfidentialFilesClient } from "@/components/files/ConfidentialFilesClient";

export const dynamic = "force-dynamic";

export default async function FilesPage() {
  await requireActiveSuperior();
  const supabase = await createSupabaseServerClient();

  const [files, eventsRes] = await Promise.all([
    listConfidentialFiles(supabase),
    supabase
      .from("events")
      .select("id, name")
      .is("archived_at", null)
      .order("event_date", { ascending: false }),
  ]);

  return (
    <ConfidentialFilesClient
      initialFiles={files}
      events={(eventsRes.data ?? []) as Pick<EventRecord, "id" | "name">[]}
      driveConfigured={isGoogleDriveConfigured()}
      oauthClientConfigured={isGoogleOAuthClientConfigured()}
    />
  );
}
