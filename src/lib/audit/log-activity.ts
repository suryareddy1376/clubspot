import { headers } from "next/headers";
import { isBackendConfigured } from "@/lib/env";
import { createBackendAdminDataClient } from "@/lib/aws/admin";
import type { BackendDataClient } from "@/lib/aws/server";
import type { MemberRole } from "@/lib/types/database";

export type ActivityAction =
  | "profile.viewed"
  | "profile.updated"
  | "event.viewed"
  | "event.created"
  | "event.updated"
  | "event.deleted"
  | "participant.enrolled"
  | "participant.removed"
  | "participants.imported"
  | "attendance.marked"
  | "marks.updated"
  | "file.uploaded"
  | "file.updated"
  | "file.downloaded"
  | "file.deleted"
  | "participant.updated"
  | "participant.deleted"
  | "participant.bulk_deleted"
  | "volunteer.added"
  | "volunteer.updated"
  | "volunteer.removed"
  | "round.created"
  | "round.deleted"
  | "round_marks.updated"
  | "member.created"
  | "member.updated"
  | "member.deactivated"
  | "search.executed";

export interface RequestAuditMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

/** Captures client IP and user-agent during an active request (safe to pass into after()). */
export async function captureRequestAuditMeta(): Promise<RequestAuditMeta> {
  const requestHeaders = await headers();
  const ipAddress =
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    requestHeaders.get("x-real-ip") ??
    null;
  const userAgent = requestHeaders.get("user-agent")?.slice(0, 250) ?? null;
  return { ipAddress, userAgent };
}

export interface LogActivityInput {
  supabase: BackendDataClient;
  actor: { id: string; role: MemberRole };
  action: ActivityAction;
  targetType?: "member" | "event" | "participant" | "file" | "page";
  targetId?: string | null;
  targetLabel?: string | null;
  metadata?: Record<string, unknown>;
  dedupeWindowSeconds?: number;
  requestMeta?: RequestAuditMeta;
}

export async function logActivity({
  supabase,
  actor,
  action,
  targetType,
  targetId = null,
  targetLabel = null,
  metadata = {},
  dedupeWindowSeconds = 0,
  requestMeta,
}: LogActivityInput): Promise<void> {
  if (actor.role === "super_admin") return;

  try {
    // Use the server-only SigV4 service_role client so inserts succeed even though
    // direct INSERT on public.activity_logs is revoked from authenticated clients.
    const writer = isBackendConfigured()
      ? createBackendAdminDataClient()
      : supabase;

    if (dedupeWindowSeconds > 0 && targetId) {
      const since = new Date(
        Date.now() - dedupeWindowSeconds * 1000
      ).toISOString();
      const { data: recent, error: dedupeError } = await writer
        .from("activity_logs")
        .select("id")
        .eq("actor_id", actor.id)
        .eq("action", action)
        .eq("target_id", targetId)
        .gte("created_at", since)
        .limit(1);

      if (dedupeError) {
        console.error("[activity-log] dedupe lookup failed:", dedupeError);
      } else if (recent?.length) {
        return;
      }
    }

    const { ipAddress, userAgent } =
      requestMeta ?? (await captureRequestAuditMeta());

    const { error } = await writer.from("activity_logs").insert({
      actor_id: actor.id,
      actor_role: actor.role,
      action,
      target_type: targetType ?? null,
      target_id: targetId,
      target_label: targetLabel,
      metadata,
      ip_address: ipAddress,
      user_agent: userAgent,
    });

    if (error) {
      console.error("[activity-log] insert failed:", error);
    }
  } catch (error) {
    console.error("[activity-log] request failed:", error);
  }
}
