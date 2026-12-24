import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import { getBackendPublicConfig } from "@/lib/env";

export type BackendDataClient = ReturnType<typeof createClient>;
export type BackendAuthUser = {
  id: string;
  email?: string;
  name?: string;
  emailVerified?: boolean;
};

export interface ServerSessionContext {
  user: BackendAuthUser | null;
  accessToken: string | null;
  client: BackendDataClient;
}

function hasSessionCookie(
  allCookies: ReadonlyArray<{ name: string; value: string }>
): boolean {
  return allCookies.some(({ name, value }) => {
    if (!value) return false;
    return (
      name.includes("amplifygen3.session") ||
      (name.endsWith(".session") && value.length > 10)
    );
  });
}

/**
 * Request-cached Amplify Gen 3 server auth + PostgREST client.
 * - Shares one verified session lookup across layout.tsx and page.tsx per request
 *   (cutting /auth/get-session HTTP round-trips in half on every portal navigation).
 * - Fast-paths signed-out visitors (e.g. "/" and "/login") with zero network calls
 *   when no session cookie is present.
 */
export const getServerBackendContext = cache(
  async (): Promise<ServerSessionContext> => {
    const { url, publishableKey } = getBackendPublicConfig();
    const cookieStore = await cookies();

    if (!hasSessionCookie(cookieStore.getAll())) {
      return {
        user: null,
        accessToken: null,
        client: createClient(url, publishableKey),
      };
    }

    const auth = createServerAuth({
      baseUrl: `${url}/auth`,
      publishableKey,
      cookies: cookieStore,
    });

    const { data: sessionData, error } = await auth.getSession();
    const session = !error ? (sessionData?.session ?? null) : null;
    const accessToken = session?.access_token ?? null;
    const user: BackendAuthUser | null = session?.user
      ? {
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
          emailVerified: session.user.emailVerified,
        }
      : null;

    const client = createClient(url, publishableKey, {
      ...(accessToken ? { webTokenProvider: () => accessToken } : {}),
    });

    return { user, accessToken, client };
  }
);

/**
 * Creates an unauthenticated (anon) Amplify Gen 3 client on the server.
 */
export function createServerAnonClient(): BackendDataClient {
  const { url, publishableKey } = getBackendPublicConfig();
  return createClient(url, publishableKey);
}
