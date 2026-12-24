import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import type {
  ConfidentialStorageProvider,
  DriveDownloadedFile,
  DriveUploadedFile,
  DriveUploadInput,
} from "@/lib/drive/types";

function getVaultConfig(): { bucket: string; region: string } | null {
  const bucket = process.env.VAULT_BUCKET_NAME?.trim();
  const region =
    process.env.VAULT_BUCKET_REGION?.trim() ??
    process.env.AWS_REGION?.trim() ??
    "ap-southeast-2";
  if (!bucket) return null;
  return { bucket, region };
}

function getPhotosConfig(): { bucket: string; region: string } | null {
  const bucket = process.env.PHOTOS_BUCKET_NAME?.trim();
  const region =
    process.env.PHOTOS_BUCKET_REGION?.trim() ??
    process.env.AWS_REGION?.trim() ??
    "ap-southeast-2";
  if (!bucket) return null;
  return { bucket, region };
}

let vaultS3Client: { region: string; client: S3Client } | null = null;
let photosS3Client: { region: string; client: S3Client } | null = null;

function getVaultClient(): { client: S3Client; bucket: string } {
  const cfg = getVaultConfig();
  if (!cfg) {
    throw new Error("VAULT_BUCKET_NAME is not configured.");
  }
  if (!vaultS3Client || vaultS3Client.region !== cfg.region) {
    vaultS3Client = {
      region: cfg.region,
      client: new S3Client({ region: cfg.region }),
    };
  }
  return { client: vaultS3Client.client, bucket: cfg.bucket };
}

function getPhotosClient(): { client: S3Client; bucket: string } {
  const cfg = getPhotosConfig();
  if (!cfg) {
    throw new Error("PHOTOS_BUCKET_NAME is not configured.");
  }
  if (!photosS3Client || photosS3Client.region !== cfg.region) {
    photosS3Client = {
      region: cfg.region,
      client: new S3Client({ region: cfg.region }),
    };
  }
  return { client: photosS3Client.client, bucket: cfg.bucket };
}

function safeExtension(fileName: string): string {
  const m = fileName.toLowerCase().match(/(\.[a-z0-9]{1,10})$/);
  return m?.[1] ?? "";
}

export function isVaultStorageConfigured(): boolean {
  return Boolean(getVaultConfig());
}

export function isPhotosStorageConfigured(): boolean {
  return Boolean(getPhotosConfig());
}

/**
 * Private Amazon S3 implementation for the Superior-only Files Vault.
 * Enforces strict Free-Tier rules: S3 Standard, SSE-S3 (AES256), no LIST calls.
 */
export class S3VaultStorageProvider implements ConfidentialStorageProvider {
  isConfigured(): boolean {
    return isVaultStorageConfigured();
  }

  async uploadPrivateFile(input: DriveUploadInput): Promise<DriveUploadedFile> {
    const { client, bucket } = getVaultClient();
    const ext = safeExtension(input.fileName);
    const key = `vault/${randomUUID()}${ext}`;

    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: input.content,
        ContentType: input.mimeType,
        StorageClass: "STANDARD",
        ServerSideEncryption: "AES256",
        Metadata: {
          "original-name": encodeURIComponent(input.fileName.slice(0, 200)),
        },
      })
    );

    return {
      driveFileId: key,
      webViewLink: "",
      sizeBytes: input.content.byteLength,
    };
  }

  async downloadPrivateFile(storageKey: string): Promise<DriveDownloadedFile> {
    const { client, bucket } = getVaultClient();
    const res = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: storageKey,
      })
    );

    if (!res.Body) {
      throw new Error("S3 returned an empty file body.");
    }

    const stream =
      res.Body instanceof Readable
        ? res.Body
        : Readable.from(res.Body as unknown as AsyncIterable<Uint8Array>);
    const origNameHeader = res.Metadata?.["original-name"];

    return {
      stream,
      mimeType: res.ContentType ?? "application/octet-stream",
      fileName: origNameHeader
        ? decodeURIComponent(origNameHeader)
        : storageKey.split("/").pop() ?? "download",
    };
  }

  async deletePrivateFile(storageKey: string): Promise<void> {
    const { client, bucket } = getVaultClient();
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: storageKey,
      })
    );
  }
}

export const vaultStorageProvider: ConfidentialStorageProvider =
  new S3VaultStorageProvider();

/** Upload a member avatar to the private S3 photos bucket (Standard, SSE-S3). */
export async function uploadMemberPhoto(
  key: string,
  buffer: Buffer,
  contentType: "image/jpeg" | "image/png" | "image/webp"
): Promise<void> {
  const { client, bucket } = getPhotosClient();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      StorageClass: "STANDARD",
      ServerSideEncryption: "AES256",
    })
  );
}

/** Fetch a member avatar by exact key (no LIST requests). */
export async function downloadMemberPhoto(key: string): Promise<{
  buffer: Buffer;
  contentType: string;
} | null> {
  const { client, bucket } = getPhotosClient();
  try {
    const res = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );
    if (!res.Body) return null;
    const bytes = await res.Body.transformToByteArray();
    return {
      buffer: Buffer.from(bytes),
      contentType: res.ContentType ?? "image/jpeg",
    };
  } catch {
    return null;
  }
}

/** Delete a member avatar by exact key. */
export async function deleteMemberPhoto(key: string): Promise<void> {
  const { client, bucket } = getPhotosClient();
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
}
