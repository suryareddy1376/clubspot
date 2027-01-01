import { createServerAnonClient } from "@/lib/aws/server";
import { isBackendConfigured } from "@/lib/env";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";

export interface PublicEventSharePayload {
  name: string;
  event_date: string;
  status: string;
  event_mode: string;
  total_registered: number;
  total_present: number;
  sessions: {
    id?: string;
    name: string;
    session_date: string | null;
    attendance_open: boolean;
    present_count: number;
  }[];
  updated_at: string;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  if (!isBackendConfigured()) {
    return apiError("Backend is not configured.", 503);
  }

  const { token } = await context.params;
  const clean = token.trim();
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(clean)) {
    return apiError("Invalid share link.", 404);
  }

  const anonClient = createServerAnonClient();
  const { data, error } = await anonClient.rpc("get_public_event_share", {
    p_token: clean,
  });

  if (error) {
    return apiInternalError(
      "public.events.share.GET",
      error,
      "Could not load shared event summary.",
      500
    );
  }

  if (!data) {
    return apiError("This share link is disabled or does not exist.", 404);
  }

  return apiOk({ summary: data as PublicEventSharePayload });
}
