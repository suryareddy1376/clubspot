import * as React from "react";
import { requireActiveMember } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const member = await requireActiveMember();
  return <AppShell member={member}>{children}</AppShell>;
}
