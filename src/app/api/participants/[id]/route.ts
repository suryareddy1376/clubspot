import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { getParticipantDetail } from "@/lib/data/club-queries";
import { participantUpdateSchema } from "@/lib/validation/schemas";
import { normalizeDepartment } from "@/lib/domain/departments";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import type { ParticipantRecord } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid participant ID.", 400);
  }

  try {
    const detail = await getParticipantDetail(
      auth.supabase,
      id,
      auth.member.role
    );
    if (!detail.participant) {
      return apiError("Participant not found.", 404);
    }
    return apiOk(detail);
  } catch (err) {
    return apiInternalError(
      "participants.GET",
      err,
      "Failed to load participant.",
      500
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid participant ID.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = participantUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid participant fields.",
      400
    );
  }

  const updateData = {
    ...parsed.data,
    ...(parsed.data.department !== undefined
      ? { department: normalizeDepartment(parsed.data.department) }
      : {}),
  };

  const { data, error } = await auth.supabase
    .from("participants")
    .update(updateData)
    .eq("id", id)
    .select("*")
    .maybeSingle<ParticipantRecord>();

  if (error) return apiError(error.message, 400);
  if (!data) return apiError("Participant not found.", 404);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "participant.updated",
    targetType: "participant",
    targetId: data.id,
    targetLabel: data.full_name,
    metadata: { changed_fields: Object.keys(parsed.data) },
  });

  return apiOk({ participant: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid participant ID.", 400);
  }

  const { data, error } = await auth.supabase
    .from("participants")
    .delete()
    .eq("id", id)
    .select("id, reg_no, full_name")
    .maybeSingle<Pick<ParticipantRecord, "id" | "reg_no" | "full_name">>();

  if (error) return apiError(error.message, 400);
  if (!data) return apiError("Participant not found.", 404);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "participant.deleted",
    targetType: "participant",
    targetId: data.id,
    targetLabel: data.full_name,
    metadata: { reg_no: data.reg_no },
  });

  return apiOk({ deletedId: data.id });
}
