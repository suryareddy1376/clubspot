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

/**
 * Creates a request-scoped Amplify Gen 3 server auth + PostgREST client.
 * Reads the incoming session cookie written by the browser client (sessionStore: "cookie"),
 * validates it with /auth, and attaches the caller's JWT so Postgres RLS applies identically.
 */
export async function getServerBackendContext(): Promise<ServerSessionContext> {
  const { url, publishableKey } = getBackendPublicConfig();
  const cookieStore = await cookies();

  const auth = createServerAuth({
    baseUrl: `${url}/auth`,
    publishableKey,
    cookies: cookieStore,
  });

  const { data: sessionData, error } = await auth.getSession();
  const session = !error ? sessionData?.session ?? null : null;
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

/**
 * Creates an unauthenticated (anon) Amplify Gen 3 client on the server
 * — used primarily for POST /api/auth/login sign-in calls.
 */
export function createServerAnonClient(): BackendDataClient {
  const { url, publishableKey } = getBackendPublicConfig();
  return createClient(url, publishableKey);
}
