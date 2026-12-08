import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { isSuperAdmin } from "@/lib/auth/roles";
import { apiError, apiOk } from "@/lib/utils/api-response";

const uuidSchema = z.string().uuid();
const actionGroups: Record<string, string[]> = {
  profile: ["profile.viewed", "profile.updated"],
  events: [
    "event.viewed",
    "event.created",
    "event.updated",
    "event.deleted",
    "participant.enrolled",
    "participants.imported",
    "attendance.marked",
    "marks.updated",
  ],
  files: ["file.uploaded", "file.updated", "file.downloaded", "file.deleted"],
  members: ["member.created", "member.updated", "member.deactivated"],
};

export async function GET(request: Request) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;
  if (!isSuperAdmin(auth.member.role)) {
    return apiError("Forbidden.", 403);
  }

  const params = new URL(request.url).searchParams;
  const action = params.get("action") ?? "all";
  const role = params.get("role") ?? "all";
  const actorId = params.get("actor_id") ?? "all";
  const query = (params.get("q") ?? "").trim();
  const limitValue = Number(params.get("limit") ?? 50);
  const offsetValue = Number(params.get("offset") ?? 0);

  if (action !== "all" && !actionGroups[action]) {
    return apiError("Invalid activity action filter.", 400);
  }
  if (role !== "all" && role !== "member" && role !== "superior") {
    return apiError("Invalid activity role filter.", 400);
  }
  if (actorId !== "all" && !uuidSchema.safeParse(actorId).success) {
    return apiError("Invalid activity actor filter.", 400);
  }
  if (query.length > 120) {
    return apiError("Search query is too long.", 400);
  }
  const limit = Number.isFinite(limitValue)
    ? Math.min(Math.max(Math.floor(limitValue), 1), 100)
    : 50;
  const offset = Number.isFinite(offsetValue)
    ? Math.min(Math.max(Math.floor(offsetValue), 0), 1000000)
    : 0;

  let logQuery = auth.supabase
    .from("activity_logs")
    .select(
      `id, action, actor_id, actor_role, target_type, target_id, target_label, metadata, ip_address, created_at, actor:members!activity_logs_actor_id_fkey(id, full_name, email, department, avatar_url:photo_path)`,
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (action !== "all") {
    logQuery = logQuery.in("action", actionGroups[action] ?? []);
  }
  if (role !== "all") {
    logQuery = logQuery.eq("actor_role", role);
  }
  if (actorId !== "all") {
    logQuery = logQuery.eq("actor_id", actorId);
  }
  if (query) {
    logQuery = logQuery.ilike("target_label", `%${query.replace(/[%_,]/g, " ")}%`);
  }

  const [{ data, count, error }, { data: metrics, error: metricsError }] =
    await Promise.all([
      logQuery,
      auth.supabase.rpc("get_activity_log_metrics"),
    ]);

  if (error) return apiError(error.message, 500);
  if (metricsError) return apiError(metricsError.message, 500);

  return apiOk({ logs: data ?? [], total: count ?? 0, metrics });
}
