import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { apiError } from "@/lib/utils/api-response";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid member ID.", 400);
  }

  const { data: member } = await auth.supabase
    .from("members")
    .select("photo_path")
    .eq("id", id)
    .maybeSingle<{ photo_path: string | null }>();

  if (!member?.photo_path) {
    return apiError("Photo not found.", 404);
  }

  const { data: blob, error } = await auth.supabase.storage
    .from("member-photos")
    .download(member.photo_path);

  if (error || !blob) {
    return apiError("Could not load profile photo.", 404);
  }

  const arrayBuffer = await blob.arrayBuffer();
  return new NextResponse(arrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": blob.type || "image/jpeg",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
