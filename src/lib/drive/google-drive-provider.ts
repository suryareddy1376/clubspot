import { Readable } from "node:stream";
import { drive, type drive_v3 } from "@googleapis/drive";
import { OAuth2Client } from "google-auth-library";
import {
  getGoogleDriveConfig,
  isGoogleDriveConfigured,
  isGoogleOAuthClientConfigured,
} from "@/lib/env";
import type {
  ConfidentialStorageProvider,
  DriveDownloadedFile,
  DriveUploadedFile,
  DriveUploadInput,
} from "./types";

const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

function createOAuthClient(): OAuth2Client {
  const { clientId, clientSecret, redirectUri } = getGoogleDriveConfig();
  return new OAuth2Client(clientId, clientSecret, redirectUri);
}

/** Generates an OAuth consent URL with drive.file scope to obtain a refresh token. */
export function buildGoogleDriveAuthUrl(state: string): string {
  if (!isGoogleOAuthClientConfigured()) {
    throw new Error(
      "Google OAuth client credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are missing."
    );
  }
  const client = createOAuthClient();
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [DRIVE_FILE_SCOPE],
    state,
  });
}

/** Exchanges a Google OAuth callback authorization code for tokens. */
export async function exchangeGoogleDriveCode(code: string): Promise<{
  refreshToken: string | null;
  expiryDate: number | null;
}> {
  if (!isGoogleOAuthClientConfigured()) {
    throw new Error("Google OAuth client credentials are missing.");
  }
  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);
  return {
    refreshToken: tokens.refresh_token ?? null,
    expiryDate: tokens.expiry_date ?? null,
  };
}

/**
 * Google Drive API v3 implementation using OAuth 2.0 (drive.file scope).
 * Files stay strictly private to the connected Drive account and are never made public.
 */
export class GoogleDriveOAuthProvider implements ConfidentialStorageProvider {
  isConfigured(): boolean {
    return isGoogleDriveConfigured();
  }

  private getDriveClient(): {
    client: drive_v3.Drive;
    folderId: string | undefined;
  } {
    if (!this.isConfigured()) {
      throw new Error(
        "Google Drive credentials are not configured yet. Provide GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REFRESH_TOKEN in .env.local."
      );
    }

    const config = getGoogleDriveConfig();
    const oauth2Client = createOAuthClient();
    oauth2Client.setCredentials({
      refresh_token: config.refreshToken,
    });

    return {
      client: drive({ version: "v3", auth: oauth2Client }),
      folderId: config.folderId,
    };
  }

  async uploadPrivateFile(input: DriveUploadInput): Promise<DriveUploadedFile> {
    const { client, folderId } = this.getDriveClient();

    const response = await client.files.create({
      requestBody: {
        name: input.fileName,
        parents: folderId ? [folderId] : undefined,
      },
      media: {
        mimeType: input.mimeType,
        body: Readable.from(input.content),
      },
      fields: "id, webViewLink, size",
    });

    const driveFileId = response.data.id;
    if (!driveFileId) {
      throw new Error("Google Drive did not return a file ID after upload.");
    }

    const parsedSize = response.data.size
      ? Number(response.data.size)
      : input.content.byteLength;

    return {
      driveFileId,
      webViewLink:
        response.data.webViewLink ??
        `https://drive.google.com/file/d/${driveFileId}/view`,
      sizeBytes: Number.isFinite(parsedSize)
        ? parsedSize
        : input.content.byteLength,
    };
  }

  async downloadPrivateFile(driveFileId: string): Promise<DriveDownloadedFile> {
    const { client } = this.getDriveClient();

    const meta = await client.files.get({
      fileId: driveFileId,
      fields: "id, name, mimeType",
    });

    const contentRes = await client.files.get(
      {
        fileId: driveFileId,
        alt: "media",
      },
      { responseType: "stream" }
    );

    return {
      stream: contentRes.data,
      mimeType: meta.data.mimeType ?? "application/octet-stream",
      fileName: meta.data.name ?? "download",
    };
  }

  async deletePrivateFile(driveFileId: string): Promise<void> {
    const { client } = this.getDriveClient();
    await client.files.delete({ fileId: driveFileId });
  }
}

export const driveStorageProvider: ConfidentialStorageProvider =
  new GoogleDriveOAuthProvider();
