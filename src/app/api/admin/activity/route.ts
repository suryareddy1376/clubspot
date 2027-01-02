import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { isSuperAdmin } from "@/lib/auth/roles";
import { isUuidString } from "@/lib/audit/format-activity";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";

const actorIdSchema = z.string().trim().min(1).max(128);
const actionGroups: Record<string, string[]> = {
  profile: ["profile.viewed", "profile.updated"],
  events: [
    "event.viewed",
    "event.created",
    "event.updated",
    "event.deleted",
    "participant.enrolled",
    "participant.removed",
    "participants.imported",
    "participant.updated",
    "participant.deleted",
    "participant.bulk_deleted",
    "attendance.marked",
    "marks.updated",
    "volunteer.added",
    "volunteer.updated",
    "volunteer.removed",
    "round.created",
    "round.deleted",
    "round_marks.updated",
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
  if (actorId !== "all" && !actorIdSchema.safeParse(actorId).success) {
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

  if (error) {
    return apiInternalError(
      "admin.activity.GET",
      error,
      "Failed to load activity logs.",
      500
    );
  }
  if (metricsError) {
    return apiInternalError(
      "admin.activity.metrics",
      metricsError,
      "Failed to load activity metrics.",
      500
    );
  }

  type RawLogRow = {
    id: string;
    action: string;
    actor_id: string;
    actor_role: string;
    target_type: string | null;
    target_id: string | null;
    target_label: string | null;
    metadata: Record<string, unknown> | null;
    ip_address: string | null;
    created_at: string;
    actor: unknown;
  };

  const rows = (data ?? []) as RawLogRow[];

  // Resolve any missing or raw-UUID target_labels for readability
  const eventIdsToResolve = new Set<string>();
  const memberIdsToResolve = new Set<string>();
  const roundIdsToResolve = new Set<string>();
  const sessionIdsToResolve = new Set<string>();

  for (const row of rows) {
    const label = (row.target_label ?? "").trim();
    const needsResolve = !label || isUuidString(label);
    if (!needsResolve) continue;
    if (row.target_type === "event" && row.target_id && isUuidString(row.target_id)) {
      eventIdsToResolve.add(row.target_id);
    }
    if (row.target_type === "member" && row.target_id && isUuidString(row.target_id)) {
      memberIdsToResolve.add(row.target_id);
    }
    if (isUuidString(label)) {
      roundIdsToResolve.add(label);
      sessionIdsToResolve.add(label);
      if (row.target_type === "member") memberIdsToResolve.add(label);
      if (row.target_type === "event") eventIdsToResolve.add(label);
    }
  }

  const eventNameMap = new Map<string, string>();
  for (const batch of chunkForInQuery(Array.from(eventIdsToResolve))) {
    const { data: evData } = await withDbRetry(async () =>
      auth.supabase.from("events").select("id, name").in("id", batch)
    );
    for (const e of (evData ?? []) as { id: string; name: string }[]) {
      eventNameMap.set(e.id, e.name);
    }
  }
  const memberNameMap = new Map<string, string>();
  for (const batch of chunkForInQuery(Array.from(memberIdsToResolve))) {
    const { data: memData } = await withDbRetry(async () =>
      auth.supabase
        .from("members")
        .select("id, full_name, email")
        .in("id", batch)
    );
    for (const m of (memData ?? []) as {
      id: string;
      full_name: string;
      email: string;
    }[]) {
      memberNameMap.set(m.id, m.full_name || m.email);
    }
  }
  const roundNameMap = new Map<string, string>();
  for (const batch of chunkForInQuery(Array.from(roundIdsToResolve))) {
    const { data: roundData } = await withDbRetry(async () =>
      auth.supabase.from("event_rounds").select("id, name").in("id", batch)
    );
    for (const r of (roundData ?? []) as { id: string; name: string }[]) {
      roundNameMap.set(r.id, r.name);
    }
  }
  const sessionNameMap = new Map<string, string>();
  for (const batch of chunkForInQuery(Array.from(sessionIdsToResolve))) {
    const { data: sessData } = await withDbRetry(async () =>
      auth.supabase.from("event_sessions").select("id, name").in("id", batch)
    );
    for (const s of (sessData ?? []) as { id: string; name: string }[]) {
      sessionNameMap.set(s.id, s.name);
    }
  }

  const resolvedLogs = rows.map((row) => {
    const rawLabel = (row.target_label ?? "").trim();
    if (rawLabel && !isUuidString(rawLabel)) {
      return row;
    }
    const eventName =
      row.target_type === "event" && row.target_id
        ? eventNameMap.get(row.target_id)
        : undefined;
    const roundName = rawLabel ? roundNameMap.get(rawLabel) : undefined;
    const sessionName = rawLabel ? sessionNameMap.get(rawLabel) : undefined;
    const memberName =
      row.target_type === "member"
        ? memberNameMap.get(rawLabel || row.target_id || "")
        : undefined;

    let resolvedLabel = "-";
    if (eventName && roundName) {
      resolvedLabel = `${eventName} · ${roundName}`;
    } else if (eventName && sessionName) {
      resolvedLabel = `${eventName} · ${sessionName}`;
    } else if (eventName) {
      resolvedLabel = eventName;
    } else if (roundName) {
      resolvedLabel = roundName;
    } else if (sessionName) {
      resolvedLabel = sessionName;
    } else if (memberName) {
      resolvedLabel = memberName;
    } else if (rawLabel && !isUuidString(rawLabel)) {
      resolvedLabel = rawLabel;
    } else if (row.target_type) {
      resolvedLabel =
        row.target_type.charAt(0).toUpperCase() + row.target_type.slice(1);
    }

    return {
      ...row,
      target_label: resolvedLabel,
    };
  });

  return apiOk({ logs: resolvedLogs, total: count ?? 0, metrics });
}

export async function DELETE() {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;
  if (!isSuperAdmin(auth.member.role)) {
    return apiError("Forbidden.", 403);
  }

  const { data, error } = await auth.supabase.rpc("clear_activity_logs");
  if (error) {
    const msg = error.message || "Failed to clear activity logs.";
    if (msg.toLowerCase().includes("forbidden")) {
      return apiError("Forbidden.", 403);
    }
    return apiInternalError(
      "admin.activity.DELETE",
      error,
      "Failed to clear activity logs.",
      500
    );
  }

  const payload = (data ?? { deleted_count: 0 }) as { deleted_count?: number };
  return apiOk({ deleted_count: Number(payload.deleted_count ?? 0) });
}
