import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { normalizeRegNo } from "@/lib/validation/schemas";
import { apiError, apiOk } from "@/lib/utils/api-response";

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
  participant_id: z.string().uuid("Invalid participant ID."),
});
const participantActionSchema = z.discriminatedUnion("action", [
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

  const [regNoResult, nameResult, emailResult, registeredResult] =
    await Promise.all([
      auth.supabase
        .from("participants")
        .select("id, reg_no, full_name, department, year_of_study, email, phone")
        .ilike("reg_no", `%${query}%`)
        .limit(50),
      auth.supabase
        .from("participants")
        .select("id, reg_no, full_name, department, year_of_study, email, phone")
        .ilike("full_name", `%${query}%`)
        .limit(50),
      auth.supabase
        .from("participants")
        .select("id, reg_no, full_name, department, year_of_study, email, phone")
        .ilike("email", `%${query}%`)
        .limit(50),
      auth.supabase
        .from("registrations")
        .select("participant_id")
        .eq("event_id", eventId),
    ]);

  const error =
    regNoResult.error ??
    nameResult.error ??
    emailResult.error ??
    registeredResult.error;
  if (error) return apiError(error.message, 500);

  const registeredIds = new Set(
    (registeredResult.data ?? []).map((registration) => registration.participant_id)
  );
  const matches = new Map<string, ParticipantSearchResult>();
  for (const participant of [
    ...(regNoResult.data ?? []),
    ...(nameResult.data ?? []),
    ...(emailResult.data ?? []),
  ]) {
    if (!registeredIds.has(participant.id)) matches.set(participant.id, participant);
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
            department: parsed.data.department,
            year_of_study: parsed.data.year_of_study,
            email: parsed.data.email,
            phone: parsed.data.phone,
          },
        ],
      }
    );

    if (error) return apiError(error.message, 400);
    return apiOk({ summary: data }, 201);
  }

  const { data: existing, error: existingError } = await auth.supabase
    .from("registrations")
    .select("id")
    .eq("event_id", eventId)
    .eq("participant_id", parsed.data.participant_id)
    .maybeSingle();

  if (existingError) return apiError(existingError.message, 500);
  if (existing) return apiOk({ enrolled: false });

  const { error } = await auth.supabase.from("registrations").insert({
    event_id: eventId,
    participant_id: parsed.data.participant_id,
  });
  if (error) return apiError(error.message, 400);

  return apiOk({ enrolled: true }, 201);
}
