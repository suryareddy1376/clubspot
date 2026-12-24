import { cookies } from "next/headers";
import { isBackendConfigured } from "@/lib/env";
import { getServerBackendContext } from "@/lib/aws/server";
import { createBackendAuthAdmin } from "@/lib/aws/admin";
import { apiOk } from "@/lib/utils/api-response";

export async function POST() {
  if (isBackendConfigured()) {
    try {
      const { user } = await getServerBackendContext();
      if (user?.id) {
        const admin = createBackendAuthAdmin();
        await admin.revokeUserSessions({ userId: user.id }).catch(() => undefined);
      }
    } catch {
      // Proceed to clear session cookies regardless
    }
  }

  // Expire any Amplify Gen 3 session cookies on the app host.
  const cookieStore = await cookies();
  for (const c of cookieStore.getAll()) {
    if (c.name.includes("amplifygen3") || c.name.endsWith(".session")) {
      cookieStore.set(c.name, "", {
        path: "/",
        maxAge: 0,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      });
    }
  }

  return apiOk({ signedOut: true });
}
