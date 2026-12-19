import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { driveStorageProvider } from "@/lib/drive/google-drive-provider";
import { fileRenameSchema } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import type { ConfidentialFileRecord } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid file ID.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = fileRenameSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid display name.",
      400
    );
  }

  // Only updates display_name in Postgres; Google Drive file ID and link remain unchanged.
  const { data, error } = await auth.supabase
    .from("files")
    .update({ display_name: parsed.data.display_name })
    .eq("id", id)
    .select("*")
    .maybeSingle<ConfidentialFileRecord>();

  if (error) return apiError(error.message, 400);
  if (!data) return apiError("File record not found.", 404);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "file.updated",
    targetType: "file",
    targetId: data.id,
    targetLabel: data.display_name,
  });

  return apiOk({ file: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid file ID.", 400);
  }

  const { data: fileRow, error: fetchError } = await auth.supabase
    .from("files")
    .select("id, drive_file_id, display_name")
    .eq("id", id)
    .maybeSingle<{ id: string; drive_file_id: string; display_name: string }>();

  if (fetchError) {
    return apiInternalError(
      "files.DELETE.lookup",
      fetchError,
      "Failed to load file metadata.",
      500
    );
  }
  if (!fileRow) return apiError("File record not found.", 404);

  if (driveStorageProvider.isConfigured()) {
    try {
      await driveStorageProvider.deletePrivateFile(fileRow.drive_file_id);
    } catch (err) {
      return apiError(
        err instanceof Error
          ? `Could not delete file from Google Drive: ${err.message}`
          : "Could not delete file from Google Drive.",
        502
      );
    }
  }

  const { error: deleteError } = await auth.supabase
    .from("files")
    .delete()
    .eq("id", id);

  if (deleteError) {
    return apiError(deleteError.message, 400);
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "file.deleted",
    targetType: "file",
    targetId: id,
    targetLabel: fileRow.display_name,
  });

  return apiOk({ deleted: true });
}
