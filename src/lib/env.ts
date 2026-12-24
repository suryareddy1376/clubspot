/** Checks whether Amplify Gen 3 backend environment variables are configured. */
export function isBackendConfigured(): boolean {
  const url = process.env.AMPLIFY_BACKEND_URL?.trim();
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim();
  return Boolean(url && key);
}

/** Checks whether the server-side private S3 member-photos bucket is configured. */
export function isPhotosBucketConfigured(): boolean {
  return Boolean(process.env.PHOTOS_BUCKET_NAME?.trim());
}

/** Checks whether the server-side private S3 Files Vault bucket is configured. */
export function isVaultBucketConfigured(): boolean {
  return Boolean(process.env.VAULT_BUCKET_NAME?.trim());
}

/** Reads public Amplify Gen 3 backend config; throws a clear error if missing. */
export function getBackendPublicConfig(): {
  url: string;
  publishableKey: string;
} {
  const url = process.env.AMPLIFY_BACKEND_URL?.trim().replace(/\/+$/, "");
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) {
    throw new Error(
      "Amplify Gen 3 backend is not configured. Set AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY."
    );
  }
  return { url, publishableKey };
}

/** Reads backend URL for server-only SigV4 admin calls (no publishable key needed). */
export function getBackendAdminUrl(): string {
  const url = process.env.AMPLIFY_BACKEND_URL?.trim().replace(/\/+$/, "");
  if (!url) {
    throw new Error("AMPLIFY_BACKEND_URL is not configured.");
  }
  return url;
}

/** Resolves the canonical public application URL for metadata and links. */
export function getAppUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (explicit) {
    return explicit;
  }
  return "http://localhost:3000";
}
