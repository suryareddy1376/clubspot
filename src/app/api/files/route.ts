import { requireApiAuth } from "@/lib/auth/session";
import { listConfidentialFiles } from "@/lib/data/club-queries";
import { driveStorageProvider } from "@/lib/drive/google-drive-provider";
import {
  ALLOWED_FILE_MIME_TYPES,
  fileUploadMetaSchema,
  MAX_CONFIDENTIAL_FILE_BYTES,
} from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { validateVaultFileSignature } from "@/lib/security/file-signature";
import type { ConfidentialFileRecord } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

function resolveAllowedMimeType(file: File): string | null {
  const mime = file.type.toLowerCase();
  if (
    (ALLOWED_FILE_MIME_TYPES as readonly string[]).includes(mime)
  ) {
    return mime;
  }
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".pdf")) return "application/pdf";
  if (lowerName.endsWith(".xlsx")) {
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (lowerName.endsWith(".xls")) return "application/vnd.ms-excel";
  if (lowerName.endsWith(".csv")) return "text/csv";
  return null;
}

export async function GET(request: Request) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const query = url.searchParams.get("q") ?? undefined;
  const category = url.searchParams.get("category") ?? undefined;
  const eventId = url.searchParams.get("eventId") ?? undefined;

  try {
    const files = await listConfidentialFiles(auth.supabase, {
      query,
      category,
      eventId,
    });
    return apiOk({
      files,
      driveConfigured: driveStorageProvider.isConfigured(),
    });
  } catch (err) {
    return apiInternalError(
      "files.GET",
      err,
      "Failed to load confidential files.",
      500
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  if (!driveStorageProvider.isConfigured()) {
    return apiError(
      "Google Drive credentials are not configured yet. Connect Google Drive in Integrations or add credentials to .env.local.",
      503
    );
  }

  const formData = await request.formData();
  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return apiError("Attach a PDF or Excel file to upload.", 400);
  }

  if (fileEntry.size === 0) {
    return apiError("The selected file is empty.", 400);
  }

  if (fileEntry.size > MAX_CONFIDENTIAL_FILE_BYTES) {
    return apiError(
      "Upload failed. The file exceeds the 4 MB upload size limit.",
      400
    );
  }

  const resolvedMime = resolveAllowedMimeType(fileEntry);
  if (!resolvedMime) {
    return apiError(
      "Unsupported file type. Upload a PDF letter or Excel/CSV file.",
      400
    );
  }

  const rawEventId = formData.get("event_id");
  const metaResult = fileUploadMetaSchema.safeParse({
    display_name: formData.get("display_name"),
    file_category: formData.get("file_category"),
    event_id:
      typeof rawEventId === "string" && rawEventId.trim() !== ""
        ? rawEventId.trim()
        : null,
  });

  if (!metaResult.success) {
    return apiError(
      metaResult.error.issues[0]?.message ?? "Invalid file metadata.",
      400
    );
  }

  const buffer = Buffer.from(await fileEntry.arrayBuffer());
  const sigCheck = validateVaultFileSignature(
    buffer,
    resolvedMime,
    fileEntry.name
  );
  if (!sigCheck.ok) {
    return apiError(sigCheck.error, 400);
  }

  let uploadedDriveFileId: string | null = null;

  try {
    const uploaded = await driveStorageProvider.uploadPrivateFile({
      fileName: fileEntry.name,
      mimeType: resolvedMime,
      content: buffer,
    });
    uploadedDriveFileId = uploaded.driveFileId;

    const { data, error } = await auth.supabase
      .from("files")
      .insert({
        drive_file_id: uploaded.driveFileId,
        drive_web_view_link: uploaded.webViewLink,
        display_name: metaResult.data.display_name,
        original_filename: fileEntry.name,
        mime_type: resolvedMime,
        file_size_bytes: uploaded.sizeBytes,
        file_category: metaResult.data.file_category,
        event_id: metaResult.data.event_id ?? null,
        uploaded_by: auth.member.id,
      })
      .select("*")
      .single<ConfidentialFileRecord>();

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to save file metadata.");
    }

    await logActivity({
      supabase: auth.supabase,
      actor: auth.member,
      action: "file.uploaded",
      targetType: "file",
      targetId: data.id,
      targetLabel: data.display_name,
      metadata: {
        category: data.file_category,
        event_id: data.event_id,
      },
    });

    return apiOk({ file: data }, 201);
  } catch (err) {
    if (uploadedDriveFileId) {
      await driveStorageProvider
        .deletePrivateFile(uploadedDriveFileId)
        .catch(() => undefined);
    }
    return apiInternalError(
      "files.POST",
      err,
      "Failed to upload file to Google Drive.",
      500
    );
  }
}
