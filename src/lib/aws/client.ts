import { createClient } from "@aws-amplifygen3/backend-client-js";

export type AmplifyBackendClient = ReturnType<typeof createClient>;

let browserClient: AmplifyBackendClient | undefined;

/**
 * Returns a singleton Amplify Gen 3 browser client.
 * Uses sessionStore: "cookie" so Next.js middleware, Server Components, and API
 * routes can read and refresh the session seamlessly on deployed cross-origin hosts.
 */
export function createAmplifyBrowserClient(): AmplifyBackendClient {
  if (browserClient) {
    return browserClient;
  }
  const url = process.env.AMPLIFY_BACKEND_URL;
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error(
      "Amplify backend environment variables are not configured."
    );
  }
  browserClient = createClient(url, publishableKey, {
    auth: { sessionStore: "cookie" },
  });
  return browserClient;
}
