import { invalidateMemberCache, requireApiAuth } from "@/lib/auth/session";
import {
  deleteMemberPhoto,
  isPhotosStorageConfigured,
  uploadMemberPhoto,
} from "@/lib/storage/s3-storage";
import { MAX_PROFILE_PHOTO_BYTES } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";

function detectImageType(
  buffer: Buffer
): { mime: "image/jpeg" | "image/png" | "image/webp"; ext: string } | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export async function POST(request: Request) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  if (!isPhotosStorageConfigured()) {
    return apiError("Private photo storage bucket is not configured yet.", 503);
  }

  const formData = await request.formData();
  const fileEntry = formData.get("photo");
  if (!(fileEntry instanceof File)) {
    return apiError("Attach an image file (JPG, PNG, or WebP).", 400);
  }

  if (fileEntry.size === 0) {
    return apiError("The uploaded image file is empty.", 400);
  }

  if (fileEntry.size > MAX_PROFILE_PHOTO_BYTES) {
    return apiError(
      "Upload failed. Profile photo must be 2 MB or smaller.",
      400
    );
  }

  const buffer = Buffer.from(await fileEntry.arrayBuffer());
  const detected = detectImageType(buffer);
  if (!detected) {
    return apiError(
      "Unsupported image format. Upload a JPG, PNG, or WebP file.",
      400
    );
  }

  const previousPath = auth.member.photo_path;
  const storagePath = `member-photos/${auth.member.id}/avatar-${Date.now()}.${detected.ext}`;

  try {
    await uploadMemberPhoto(storagePath, buffer, detected.mime);
  } catch (err) {
    return apiInternalError(
      "profile.photo.POST.s3",
      err,
      "Photo upload failed.",
      502
    );
  }

  const { error: updateError } = await auth.supabase
    .from("members")
    .update({ photo_path: storagePath })
    .eq("id", auth.member.id);

  if (updateError) {
    await deleteMemberPhoto(storagePath).catch(() => undefined);
    return apiInternalError(
      "profile.photo.POST.db",
      updateError,
      "Failed to update member photo record.",
      400
    );
  }

  if (previousPath && previousPath !== storagePath) {
    await deleteMemberPhoto(previousPath).catch(() => undefined);
  }
  invalidateMemberCache(auth.member.id);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "profile.updated",
    targetType: "member",
    targetId: auth.member.id,
    targetLabel: auth.member.full_name,
    metadata: { changed_fields: ["photo_path"] },
  });

  return apiOk({ photo_path: storagePath });
}

export async function DELETE() {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const currentPath = auth.member.photo_path;
  if (currentPath && isPhotosStorageConfigured()) {
    await deleteMemberPhoto(currentPath).catch(() => undefined);
  }

  const { error } = await auth.supabase
    .from("members")
    .update({ photo_path: null })
    .eq("id", auth.member.id);

  if (error) {
    return apiInternalError(
      "profile.photo.DELETE",
      error,
      "Failed to remove profile photo.",
      400
    );
  }
  invalidateMemberCache(auth.member.id);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "profile.updated",
    targetType: "member",
    targetId: auth.member.id,
    targetLabel: auth.member.full_name,
    metadata: { changed_fields: ["photo_path"] },
  });

  return apiOk({ photo_path: null });
}
