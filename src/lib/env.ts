/** Checks whether Supabase public client environment variables are configured. */
export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      anonKey &&
      !url.includes("your-project-ref") &&
      !anonKey.includes("your-supabase-anon-key")
  );
}

/** Checks whether the server-only Supabase service role key is configured. */
export function isSupabaseAdminConfigured(): boolean {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(
    isSupabaseConfigured() &&
      serviceKey &&
      !serviceKey.includes("your-supabase-service-role-key")
  );
}

/** Checks whether Google Drive OAuth client credentials are present. */
export function isGoogleOAuthClientConfigured(): boolean {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return Boolean(
    clientId &&
      clientSecret &&
      !clientId.includes("your-google-oauth-client-id") &&
      !clientSecret.includes("your-google-oauth-client-secret")
  );
}

/** Checks whether full Google Drive upload/download credentials are ready. */
export function isGoogleDriveConfigured(): boolean {
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;
  return Boolean(
    isGoogleOAuthClientConfigured() &&
      refreshToken &&
      !refreshToken.includes("your-google-oauth-refresh-token")
  );
}

/** Reads public Supabase config; throws a clear setup error if missing. */
export function getSupabasePublicConfig(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local."
    );
  }
  return { url, anonKey };
}

/** Reads server-only Supabase service role config; throws if missing. */
export function getSupabaseAdminConfig(): {
  url: string;
  serviceRoleKey: string;
} {
  const { url } = getSupabasePublicConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing in .env.local for admin member actions."
    );
  }
  return { url, serviceRoleKey };
}

/** Resolves the canonical public application URL across local dev and Vercel deployments. */
export function getAppUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (explicit && !explicit.includes("localhost")) {
    return explicit;
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return explicit || "http://localhost:3000";
}

/** Reads Google Drive OAuth configuration from server environment variables. */
export function getGoogleDriveConfig(): {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  refreshToken: string;
  folderId: string | undefined;
} {
  const clientId = process.env.GOOGLE_CLIENT_ID ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET ?? "";
  const appUrl = getAppUrl();
  const rawRedirect = process.env.GOOGLE_REDIRECT_URI?.trim();
  const redirectUri =
    rawRedirect && !(process.env.VERCEL && rawRedirect.includes("localhost"))
      ? rawRedirect
      : `${appUrl}/api/drive/callback`;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN ?? "";
  const rawFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();
  const folderId =
    rawFolderId && !rawFolderId.includes("your-private-drive-folder-id")
      ? rawFolderId
      : undefined;

  return {
    clientId,
    clientSecret,
    redirectUri,
    refreshToken,
    folderId,
  };
}
