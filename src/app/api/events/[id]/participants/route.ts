import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { extractRegNoFromEmail } from "@/lib/data/club-queries";
import { normalizeRegNo } from "@/lib/validation/schemas";
import { normalizeDepartment } from "@/lib/domain/departments";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();
const addParticipantSchema = z.object({
  action: z.literal("add"),
  reg_no: z
    .string()
    .trim()
    .min(2, "Registration number is required.")
    .max(40)
    .transform(normalizeRegNo)
    .refine(
      (value) => /^[A-Z0-9][A-Z0-9/_-]{1,39}$/.test(value),
      "Enter a valid registration number."
    ),
  full_name: z.string().trim().min(1).max(120),
  department: z.string().trim().min(1).max(100),
  year_of_study: z.string().trim().max(40).default(""),
  email: z
    .string()
    .trim()
    .max(254)
    .refine(
      (value) => value === "" || z.string().email().safeParse(value).success,
      "Enter a valid email address."
    )
    .transform((value) => value.toLowerCase())
    .default(""),
  phone: z.string().trim().max(30).default(""),
});
const enrollParticipantSchema = z.object({
  action: z.literal("enroll"),
  participant_id: z.string().uuid("Invalid participant ID.").optional(),
  member_id: z.string().trim().min(1, "Invalid member ID.").max(128).optional(),
}).refine(
  (value) => Boolean(value.participant_id) !== Boolean(value.member_id),
  "Provide either a participant ID or a member ID."
);
const participantActionSchema = z.union([
  addParticipantSchema,
  enrollParticipantSchema,
]);

interface ParticipantSearchResult {
  id: string;
  reg_no: string;
  full_name: string;
  department: string;
  year_of_study: string;
  email: string;
  phone: string;
  source: "participant" | "member";
  member_id?: string;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id: eventId } = await context.params;
  if (!uuidSchema.safeParse(eventId).success) {
    return apiError("Invalid event ID.", 400);
  }

  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 2) return apiOk({ participants: [] });
  if (query.length > 80) return apiError("Search query is too long.", 400);

  // Throttle into small batches (max 3 concurrent queries) to avoid saturating branch connections.
  const [regNoResult, nameResult, emailResult] = await Promise.all([
    withDbRetry(async () =>
      auth.supabase
        .from("participants")
        .select("id, reg_no, full_name, department, year_of_study, email, phone")
        .ilike("reg_no", `%${query}%`)
        .limit(50)
    ),
    withDbRetry(async () =>
      auth.supabase
        .from("participants")
        .select("id, reg_no, full_name, department, year_of_study, email, phone")
        .ilike("full_name", `%${query}%`)
        .limit(50)
    ),
    withDbRetry(async () =>
      auth.supabase
        .from("participants")
        .select("id, reg_no, full_name, department, year_of_study, email, phone")
        .ilike("email", `%${query}%`)
        .limit(50)
    ),
  ]);

  const [registeredResult, memberNameResult] = await Promise.all([
    withDbRetry(async () =>
      auth.supabase
        .from("registrations")
        .select("participant_id")
        .eq("event_id", eventId)
    ),
    withDbRetry(async () =>
      auth.supabase
        .from("members")
        .select("id, email, full_name, department, year_of_study")
        .eq("is_active", true)
        .neq("role", "super_admin")
        .ilike("full_name", `%${query}%`)
        .limit(50)
    ),
  ]);

  const [memberEmailResult, memberDepartmentResult] = await Promise.all([
    withDbRetry(async () =>
      auth.supabase
        .from("members")
        .select("id, email, full_name, department, year_of_study")
        .eq("is_active", true)
        .neq("role", "super_admin")
        .ilike("email", `%${query}%`)
        .limit(50)
    ),
    withDbRetry(async () =>
      auth.supabase
        .from("members")
        .select("id, email, full_name, department, year_of_study")
        .eq("is_active", true)
        .neq("role", "super_admin")
        .ilike("department", `%${query}%`)
        .limit(50)
    ),
  ]);

  const error =
    regNoResult.error ??
    nameResult.error ??
    emailResult.error ??
    registeredResult.error ??
    memberNameResult.error ??
    memberEmailResult.error ??
    memberDepartmentResult.error;
  if (error) return apiError(error.message, 500);

  const registeredIds = new Set(
    (registeredResult.data ?? []).map((registration) => registration.participant_id)
  );
  const memberMatches = new Map<
    string,
    {
      id: string;
      email: string;
      full_name: string;
      department: string;
      year_of_study: string;
    }
  >();
  for (const member of [
    ...(memberNameResult.data ?? []),
    ...(memberEmailResult.data ?? []),
    ...(memberDepartmentResult.data ?? []),
  ]) {
    memberMatches.set(member.id, member);
  }

  const memberEmails = Array.from(
    new Set(
      Array.from(memberMatches.values())
        .map((member) => member.email.trim().toLowerCase())
        .filter(Boolean)
    )
  );
  const memberRegNos = Array.from(
    new Set(
      Array.from(memberMatches.values())
        .map((member) => extractRegNoFromEmail(member.email))
        .filter((regNo): regNo is string => Boolean(regNo))
    )
  );
  const participantsByEmailData: {
    id: string;
    reg_no: string;
    full_name: string;
    department: string;
    year_of_study: string;
    email: string;
    phone: string;
  }[] = [];
  for (const batch of chunkForInQuery(memberEmails)) {
    const res = await withDbRetry(async () =>
      auth.supabase
        .from("participants")
        .select("id, reg_no, full_name, department, year_of_study, email, phone")
        .in("email", batch)
    );
    if (res.error) return apiError(res.error.message, 500);
    participantsByEmailData.push(...(res.data ?? []));
  }

  const participantsByRegNoData: typeof participantsByEmailData = [];
  for (const batch of chunkForInQuery(memberRegNos)) {
    const res = await withDbRetry(async () =>
      auth.supabase
        .from("participants")
        .select("id, reg_no, full_name, department, year_of_study, email, phone")
        .in("reg_no", batch)
    );
    if (res.error) return apiError(res.error.message, 500);
    participantsByRegNoData.push(...(res.data ?? []));
  }

  const participantRows = new Map<
    string,
    {
      id: string;
      reg_no: string;
      full_name: string;
      department: string;
      year_of_study: string;
      email: string;
      phone: string;
    }
  >();
  for (const participant of [
    ...(regNoResult.data ?? []),
    ...(nameResult.data ?? []),
    ...(emailResult.data ?? []),
    ...participantsByEmailData,
    ...participantsByRegNoData,
  ]) {
    participantRows.set(participant.id, participant);
  }

  const matches = new Map<string, ParticipantSearchResult>();
  const participantIdByEmail = new Map<string, string>();
  const participantIdByRegNo = new Map<string, string>();
  for (const participant of participantRows.values()) {
    const email = participant.email.trim().toLowerCase();
    const regNo = normalizeRegNo(participant.reg_no);
    if (email) participantIdByEmail.set(email, participant.id);
    if (regNo) participantIdByRegNo.set(regNo, participant.id);
    if (registeredIds.has(participant.id)) continue;

    const key = email || `participant:${participant.id}`;
    if (!matches.has(key)) {
      matches.set(key, { ...participant, source: "participant" });
    }
  }

  for (const member of memberMatches.values()) {
    const email = member.email.trim().toLowerCase();
    const regNo = extractRegNoFromEmail(member.email);
    const participantId =
      participantIdByEmail.get(email) ??
      (regNo ? participantIdByRegNo.get(regNo) : undefined);
    if (participantId) continue;

    matches.set(`member:${email}`, {
      id: member.id,
      member_id: member.id,
      reg_no: regNo ?? "",
      full_name: member.full_name.trim() || member.email,
      department: member.department,
      year_of_study: member.year_of_study,
      email: member.email.trim().toLowerCase(),
      phone: "",
      source: "member",
    });
  }

  return apiOk({
    participants: Array.from(matches.values())
      .sort((a, b) => a.full_name.localeCompare(b.full_name))
      .slice(0, 50),
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id: eventId } = await context.params;
  if (!uuidSchema.safeParse(eventId).success) {
    return apiError("Invalid event ID.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = participantActionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid participant request.",
      400
    );
  }

  if (parsed.data.action === "add") {
    const { data, error } = await auth.supabase.rpc(
      "import_event_participants",
      {
        p_event_id: eventId,
        p_rows: [
          {
            reg_no: parsed.data.reg_no,
            full_name: parsed.data.full_name,
            department: normalizeDepartment(parsed.data.department),
            year_of_study: parsed.data.year_of_study,
            email: parsed.data.email,
            phone: parsed.data.phone,
          },
        ],
      }
    );

    if (error) return apiError(error.message, 400);
    await logActivity({
      supabase: auth.supabase,
      actor: auth.member,
      action: "participants.imported",
      targetType: "event",
      targetId: eventId,
      targetLabel: "Event participants",
      metadata: { summary: data },
    });
    return apiOk({ summary: data }, 201);
  }

  if (parsed.data.member_id) {
    const { data: member, error: memberError } = await auth.supabase
      .from("members")
      .select("id, email, full_name, department, year_of_study")
      .eq("id", parsed.data.member_id)
      .eq("is_active", true)
      .maybeSingle();

    if (memberError) return apiError(memberError.message, 500);
    if (!member) return apiError("Active club member was not found.", 404);

    const regNo = extractRegNoFromEmail(member.email);
    if (!regNo) {
      return apiError(
        "A registration number could not be derived from this member's institutional email.",
        400
      );
    }

    const { data, error } = await auth.supabase.rpc(
      "import_event_participants",
      {
        p_event_id: eventId,
        p_rows: [
          {
            reg_no: regNo,
            full_name: member.full_name.trim() || member.email,
            department: normalizeDepartment(member.department) || "Unspecified",
            year_of_study: member.year_of_study,
            email: member.email,
            phone: "",
          },
        ],
      }
    );

    if (error) return apiError(error.message, 400);
    const summary = data as { new_registrations?: number } | null;
    const enrolled = (summary?.new_registrations ?? 0) > 0;
    if (enrolled) {
      await logActivity({
        supabase: auth.supabase,
        actor: auth.member,
        action: "participant.enrolled",
        targetType: "event",
        targetId: eventId,
        targetLabel: "Event participant",
        metadata: { member_id: member.id },
      });
    }
    return apiOk({ enrolled }, enrolled ? 201 : 200);
  }

  const participantId = parsed.data.participant_id;
  if (!participantId) {
    return apiError("Provide a participant or club member to enroll.", 400);
  }

  const { data: existing, error: existingError } = await auth.supabase
    .from("registrations")
    .select("id")
    .eq("event_id", eventId)
    .eq("participant_id", participantId)
    .maybeSingle();

  if (existingError) return apiError(existingError.message, 500);
  if (existing) return apiOk({ enrolled: false });

  const { error } = await auth.supabase.from("registrations").insert({
    event_id: eventId,
    participant_id: participantId,
  });
  if (error) return apiError(error.message, 400);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "participant.enrolled",
    targetType: "event",
    targetId: eventId,
    targetLabel: "Event participant",
    metadata: { participant_id: participantId },
  });

  return apiOk({ enrolled: true }, 201);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id: eventId } = await context.params;
  if (!uuidSchema.safeParse(eventId).success) {
    return apiError("Invalid event ID.", 400);
  }

  const url = new URL(request.url);
  const registrationId = url.searchParams.get("registrationId") ?? "";
  if (!uuidSchema.safeParse(registrationId).success) {
    return apiError("Invalid registrationId query parameter.", 400);
  }

  const [eventRes, regRes] = await Promise.all([
    auth.supabase
      .from("events")
      .select("id, name")
      .eq("id", eventId)
      .maybeSingle<{ id: string; name: string }>(),
    auth.supabase
      .from("registrations")
      .select(
        "id, event_id, participant_id, team_name, attended, participants ( reg_no, full_name )"
      )
      .eq("id", registrationId)
      .eq("event_id", eventId)
      .maybeSingle(),
  ]);

  if (eventRes.error) {
    return apiInternalError(
      "events.participants.DELETE.event",
      eventRes.error,
      "Failed to load event.",
      500
    );
  }
  if (!eventRes.data) {
    return apiError("Event not found.", 404);
  }
  if (regRes.error) {
    return apiInternalError(
      "events.participants.DELETE.lookup",
      regRes.error,
      "Failed to look up registration.",
      500
    );
  }
  if (!regRes.data) {
    return apiError("Participant is not registered for this event.", 404);
  }

  const rawParticipant = regRes.data.participants as
    | { reg_no: string; full_name: string }
    | { reg_no: string; full_name: string }[]
    | null;
  const participant = Array.isArray(rawParticipant)
    ? rawParticipant[0]
    : rawParticipant;

  const [{ data: baseMark }, { data: roundMark }] = await Promise.all([
    auth.supabase
      .from("event_marks")
      .select("id")
      .eq("registration_id", registrationId)
      .maybeSingle(),
    auth.supabase
      .from("round_marks")
      .select("id")
      .eq("registration_id", registrationId)
      .limit(1)
      .maybeSingle(),
  ]);

  const { error: deleteError } = await auth.supabase
    .from("registrations")
    .delete()
    .eq("id", registrationId)
    .eq("event_id", eventId);

  if (deleteError) {
    return apiInternalError(
      "events.participants.DELETE",
      deleteError,
      "Failed to remove participant from event.",
      500
    );
  }

  const regNo = participant?.reg_no ?? "";
  const fullName = participant?.full_name ?? "Participant";

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "participant.removed",
    targetType: "event",
    targetId: eventId,
    targetLabel: regNo
      ? `${eventRes.data.name} · ${regNo}`
      : eventRes.data.name,
    metadata: {
      registration_id: registrationId,
      participant_id: regRes.data.participant_id,
      reg_no: regNo,
      full_name: fullName,
      team_name: regRes.data.team_name ?? "",
      was_attended: regRes.data.attended,
      had_marks: Boolean(baseMark || roundMark),
    },
  });

  return apiOk({
    removed: true,
    registrationId,
    participantName: fullName,
  });
}
