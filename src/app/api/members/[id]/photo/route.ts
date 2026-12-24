import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import {
  downloadMemberPhoto,
  isPhotosStorageConfigured,
} from "@/lib/storage/s3-storage";
import { apiError } from "@/lib/utils/api-response";

const memberIdSchema = z.string().trim().min(1).max(128);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!memberIdSchema.safeParse(id).success) {
    return apiError("Invalid member ID.", 400);
  }

  if (!isPhotosStorageConfigured()) {
    return apiError("Photo storage is not configured yet.", 503);
  }

  const { data: member } = await auth.supabase
    .from("members")
    .select("photo_path")
    .eq("id", id)
    .maybeSingle<{ photo_path: string | null }>();

  if (!member?.photo_path) {
    return apiError("Photo not found.", 404);
  }

  const photo = await downloadMemberPhoto(member.photo_path);
  if (!photo) {
    return apiError("Could not load profile photo.", 404);
  }

  return new NextResponse(new Uint8Array(photo.buffer), {
    status: 200,
    headers: {
      "Content-Type": photo.contentType,
      // Cache avatars in the browser to minimize S3 GET requests under Free Tier caps.
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
