import { requireApiAuth } from "@/lib/auth/session";
import { getOverallDashboardSummary } from "@/lib/data/club-queries";
import { apiInternalError, apiOk } from "@/lib/utils/api-response";

export async function GET() {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  try {
    const summary = await getOverallDashboardSummary(auth.supabase);
    return apiOk({ summary });
  } catch (err) {
    return apiInternalError(
      "dashboard.GET",
      err,
      "Failed to load dashboard.",
      500
    );
  }
}
