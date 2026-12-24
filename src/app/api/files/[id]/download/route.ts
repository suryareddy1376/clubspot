import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { vaultStorageProvider } from "@/lib/storage/s3-storage";
import { apiError, apiInternalError } from "@/lib/utils/api-response";
import type { ConfidentialFileRecord } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();

function sanitizeDownloadFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, "_").trim() || "club-file";
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid file ID.", 400);
  }

  if (!vaultStorageProvider.isConfigured()) {
    return apiError(
      "Private S3 Vault bucket is not configured yet.",
      503
    );
  }

  const { data: fileRow, error } = await auth.supabase
    .from("files")
    .select("*")
    .eq("id", id)
    .maybeSingle<ConfidentialFileRecord>();

  if (error) {
    return apiInternalError(
      "files.download.GET",
      error,
      "Failed to load file metadata.",
      500
    );
  }
  if (!fileRow) return apiError("File not found.", 404);

  try {
    const downloaded = await vaultStorageProvider.downloadPrivateFile(
      fileRow.drive_file_id
    );

    await logActivity({
      supabase: auth.supabase,
      actor: auth.member,
      action: "file.downloaded",
      targetType: "file",
      targetId: fileRow.id,
      targetLabel: fileRow.display_name,
    });

    const extMatch = fileRow.original_filename.match(/(\.[a-z0-9]+)$/i);
    const ext = extMatch?.[1] ?? "";
    const baseDisplay = fileRow.display_name;
    const downloadName = baseDisplay.toLowerCase().endsWith(ext.toLowerCase())
      ? baseDisplay
      : `${baseDisplay}${ext}`;

    const readable =
      downloaded.stream instanceof Readable
        ? downloaded.stream
        : Readable.from(downloaded.stream);
    const webStream = Readable.toWeb(readable);

    return new NextResponse(webStream as unknown as ReadableStream, {
      status: 200,
      headers: {
        "Content-Type": fileRow.mime_type || downloaded.mimeType,
        "Content-Disposition": `attachment; filename="${sanitizeDownloadFilename(downloadName)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return apiInternalError(
      "files.download.GET",
      err,
      "Failed to download file from private S3 Vault.",
      502
    );
  }
}
