import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import {
  eventVolunteerAddSchema,
  eventVolunteerUpdateSchema,
} from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";
import { logActivity } from "@/lib/audit/log-activity";
import type { EventVolunteerViewItem, MemberRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid event ID.", 400);
  }

  const { data: rows, error } = await auth.supabase
    .from("event_volunteers")
    .select("id, event_id, member_id, can_mark_attendance, added_by, created_at")
    .eq("event_id", id)
    .order("created_at", { ascending: true });

  if (error) {
    return apiInternalError(
      "events.volunteers.GET",
      error,
      "Failed to load event volunteers.",
      500
    );
  }

  const list = rows ?? [];
  if (list.length === 0) return apiOk({ volunteers: [] });

  const memberIds = Array.from(new Set(list.map((r) => r.member_id as string)));
  const memberMap = new Map<
    string,
    Pick<MemberRecord, "id" | "full_name" | "email" | "role" | "department">
  >();
  for (const batch of chunkForInQuery(memberIds)) {
    const { data: membersData } = await withDbRetry(async () =>
      auth.supabase
        .from("members")
        .select("id, full_name, email, role, department")
        .in("id", batch)
    );
    for (const m of (membersData ?? []) as Pick<
      MemberRecord,
      "id" | "full_name" | "email" | "role" | "department"
    >[]) {
      memberMap.set(m.id, m);
    }
  }

  const volunteers: EventVolunteerViewItem[] = list.map((r) => {
    const m = memberMap.get(r.member_id as string);
    return {
      id: r.id as string,
      event_id: r.event_id as string,
      member_id: r.member_id as string,
      can_mark_attendance: Boolean(r.can_mark_attendance),
      added_by: (r.added_by as string | null) ?? null,
      created_at: r.created_at as string,
      member_name: m?.full_name || m?.email || "Club Member",
      member_email: m?.email || "",
      member_role: m?.role ?? "member",
      member_department: m?.department || "",
    };
  });

  return apiOk({ volunteers });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid event ID.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  // Support bulk assignment when member_ids array is provided
  const rawBulk =
    typeof body === "object" && body !== null && "member_ids" in body
      ? (body as { member_ids?: unknown; can_mark_attendance?: unknown })
      : null;

  if (rawBulk && Array.isArray(rawBulk.member_ids)) {
    const bulkSchema = z.object({
      member_ids: z.array(z.string().trim().min(1).max(128)).min(1).max(100),
      can_mark_attendance: z.boolean().default(true),
    });
    const parsedBulk = bulkSchema.safeParse(rawBulk);
    if (!parsedBulk.success) {
      return apiError(
        parsedBulk.error.issues[0]?.message ?? "Invalid bulk volunteer payload.",
        400
      );
    }
    const uniqueIds = Array.from(new Set(parsedBulk.data.member_ids));
    const validMembers: Pick<
      MemberRecord,
      "id" | "full_name" | "email" | "role" | "department"
    >[] = [];
    for (const batch of chunkForInQuery(uniqueIds)) {
      const { data: targetMembers, error: mErr } = await withDbRetry(async () =>
        auth.supabase
          .from("members")
          .select("id, full_name, email, role, department")
          .in("id", batch)
      );
      if (mErr) {
        return apiError("Failed to look up selected members.", 500);
      }
      validMembers.push(
        ...((targetMembers ?? []) as Pick<
          MemberRecord,
          "id" | "full_name" | "email" | "role" | "department"
        >[])
      );
    }

    if (validMembers.length === 0) {
      return apiError("No valid members found for assignment.", 404);
    }
    const rows = validMembers.map((m) => ({
      event_id: id,
      member_id: m.id,
      can_mark_attendance: parsedBulk.data.can_mark_attendance,
      added_by: auth.member.id,
    }));

    const { data: upserted, error: upsertError } = await auth.supabase
      .from("event_volunteers")
      .upsert(rows, { onConflict: "event_id,member_id" })
      .select("id, event_id, member_id, can_mark_attendance, added_by, created_at");

    if (upsertError) {
      return apiError(upsertError.message, 400);
    }

    const mMap = new Map(validMembers.map((m) => [m.id, m]));
    const volunteers: EventVolunteerViewItem[] = (upserted ?? []).map((r) => {
      const m = mMap.get(r.member_id as string);
      return {
        id: r.id as string,
        event_id: r.event_id as string,
        member_id: r.member_id as string,
        can_mark_attendance: Boolean(r.can_mark_attendance),
        added_by: (r.added_by as string | null) ?? null,
        created_at: r.created_at as string,
        member_name: m?.full_name || m?.email || "Club Member",
        member_email: m?.email || "",
        member_role: m?.role ?? "member",
        member_department: m?.department || "",
      };
    });

    await logActivity({
      supabase: auth.supabase,
      actor: auth.member,
      action: "volunteer.added",
      targetType: "event",
      targetId: id,
      targetLabel: `${volunteers.length} volunteers`,
      metadata: {
        count: volunteers.length,
        can_mark_attendance: parsedBulk.data.can_mark_attendance,
      },
    });

    return apiOk({ volunteers, count: volunteers.length }, 201);
  }

  const parsed = eventVolunteerAddSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid volunteer details.",
      400
    );
  }

  const { data: targetMember } = await auth.supabase
    .from("members")
    .select("id, full_name, email, role, department")
    .eq("id", parsed.data.member_id)
    .maybeSingle<
      Pick<MemberRecord, "id" | "full_name" | "email" | "role" | "department">
    >();

  if (!targetMember) {
    return apiError("Selected member not found.", 404);
  }

  const { data, error } = await auth.supabase
    .from("event_volunteers")
    .upsert(
      {
        event_id: id,
        member_id: parsed.data.member_id,
        can_mark_attendance: parsed.data.can_mark_attendance,
        added_by: auth.member.id,
      },
      { onConflict: "event_id,member_id" }
    )
    .select("id, event_id, member_id, can_mark_attendance, added_by, created_at")
    .single();

  if (error || !data) {
    return apiError(error?.message ?? "Could not add volunteer.", 400);
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "volunteer.added",
    targetType: "event",
    targetId: id,
    targetLabel: targetMember.full_name || targetMember.email,
    metadata: {
      member_id: targetMember.id,
      can_mark_attendance: parsed.data.can_mark_attendance,
    },
  });

  const volunteer: EventVolunteerViewItem = {
    id: data.id as string,
    event_id: data.event_id as string,
    member_id: data.member_id as string,
    can_mark_attendance: Boolean(data.can_mark_attendance),
    added_by: (data.added_by as string | null) ?? null,
    created_at: data.created_at as string,
    member_name: targetMember.full_name || targetMember.email,
    member_email: targetMember.email,
    member_role: targetMember.role,
    member_department: targetMember.department,
  };

  return apiOk({ volunteer }, 201);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid event ID.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = eventVolunteerUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid volunteer update.",
      400
    );
  }

  const { data, error } = await auth.supabase
    .from("event_volunteers")
    .update({ can_mark_attendance: parsed.data.can_mark_attendance })
    .eq("event_id", id)
    .eq("member_id", parsed.data.member_id)
    .select("id, event_id, member_id, can_mark_attendance, added_by, created_at")
    .maybeSingle();

  if (error) return apiError(error.message, 400);
  if (!data) return apiError("Volunteer assignment not found.", 404);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "volunteer.updated",
    targetType: "event",
    targetId: id,
    targetLabel: parsed.data.member_id,
    metadata: {
      member_id: parsed.data.member_id,
      can_mark_attendance: parsed.data.can_mark_attendance,
    },
  });

  return apiOk({ volunteer: data });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid event ID.", 400);
  }

const memberIdSchema = z.string().trim().min(1).max(128);
  const url = new URL(request.url);
  const memberId = url.searchParams.get("member_id") ?? "";
  if (!memberIdSchema.safeParse(memberId).success) {
    return apiError("Invalid member_id query parameter.", 400);
  }

  const { data, error } = await auth.supabase
    .from("event_volunteers")
    .delete()
    .eq("event_id", id)
    .eq("member_id", memberId)
    .select("id, member_id")
    .maybeSingle();

  if (error) return apiError(error.message, 400);
  if (!data) return apiError("Volunteer assignment not found.", 404);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "volunteer.removed",
    targetType: "event",
    targetId: id,
    targetLabel: memberId,
    metadata: { member_id: memberId },
  });

  return apiOk({ deleted: true, member_id: memberId });
}
