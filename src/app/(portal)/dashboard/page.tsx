import { requireActiveSuperior } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getOverallDashboardSummary } from "@/lib/data/club-queries";
import { OverallDashboardView } from "@/components/dashboard/OverallDashboardView";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireActiveSuperior();
  const supabase = await createSupabaseServerClient();
  const summary = await getOverallDashboardSummary(supabase);

  return <OverallDashboardView summary={summary} />;
}
