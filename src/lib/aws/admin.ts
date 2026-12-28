import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { getBackendAdminUrl } from "@/lib/env";

/**
 * Server-only Amplify Gen 3 Auth admin client (SigV4 signed, NO static secret key).
 * Bypasses user auth checks — call ONLY after verifying Superior / Super Admin role.
 */
export function createBackendAuthAdmin() {
  const url = getBackendAdminUrl();
  return createServerAdmin({
    baseUrl: `${url}/auth`,
  });
}

let cachedAdminDataClient: {
  url: string;
  client: ReturnType<typeof createClient>;
} | null = null;

/**
 * Server-only Amplify Gen 3 Data client signed as service_role via AWS SigV4.
 * Cached at module scope to reuse AWS credentials across warm invocations.
 * Bypasses RLS: call ONLY for trusted server admin operations (member provisioning,
 * super_admin audit writes, or cross-user checks after verifying caller role).
 */
export function createBackendAdminDataClient() {
  const url = getBackendAdminUrl();
  if (cachedAdminDataClient && cachedAdminDataClient.url === url) {
    return cachedAdminDataClient.client;
  }
  const client = createClient(url, {
    awsCredentialsProvider: fromNodeProviderChain(),
  });
  cachedAdminDataClient = { url, client };
  return client;
}
