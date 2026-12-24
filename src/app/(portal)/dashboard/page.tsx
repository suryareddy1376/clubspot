import { requireActiveSuperior } from "@/lib/auth/session";
import { getServerBackendContext } from "@/lib/aws/server";
import { getOverallDashboardSummary } from "@/lib/data/club-queries";
import { OverallDashboardView } from "@/components/dashboard/OverallDashboardView";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireActiveSuperior();
  const { client: supabase } = await getServerBackendContext();
  const summary = await getOverallDashboardSummary(supabase);

  return <OverallDashboardView summary={summary} />;
}
