import type { MemberRole } from "@/lib/types/database";

export function isSuperAdmin(role?: string | null): role is "super_admin" {
  return role === "super_admin";
}

export function isSuperiorOrAbove(
  role?: string | null
): role is "superior" | "super_admin" {
  return role === "superior" || role === "super_admin";
}

export function getRoleHome(role: MemberRole): "/dashboard" | "/events" {
  return isSuperiorOrAbove(role) ? "/dashboard" : "/events";
}
