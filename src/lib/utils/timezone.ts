import type { MemberRole } from "@/lib/types/database";
import { isSuperiorOrAbove } from "@/lib/auth/roles";

export const DEFAULT_CLUB_TIMEZONE =
  process.env.CLUB_TIMEZONE ?? "Asia/Kolkata";

/**
 * Returns YYYY-MM-DD in the club's configured timezone so same-day undo checks
 * match local club calendar days rather than UTC server midnight.
 */
export function getLocalDateKey(
  dateInput: Date | string,
  timeZone: string = DEFAULT_CLUB_TIMEZONE
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Evaluates whether the current user may undo a specific present marking. */
export function canUserUnmarkAttendance(params: {
  role: MemberRole;
  currentMemberId: string;
  attended: boolean;
  markedBy: string | null;
  markedAt: string | null;
  now?: Date;
  timeZone?: string;
}): { allowed: boolean; reason?: string } {
  if (!params.attended) {
    return { allowed: false, reason: "Participant is not marked present." };
  }
  if (isSuperiorOrAbove(params.role)) {
    return { allowed: true };
  }
  if (!params.markedBy || params.markedBy !== params.currentMemberId) {
    return {
      allowed: false,
      reason: "Only the member who marked attendance or a superior can undo it.",
    };
  }
  if (!params.markedAt) {
    return { allowed: false, reason: "Missing timestamp for attendance marking." };
  }
  const tz = params.timeZone ?? DEFAULT_CLUB_TIMEZONE;
  const markedDate = getLocalDateKey(params.markedAt, tz);
  const todayDate = getLocalDateKey(params.now ?? new Date(), tz);
  if (!markedDate || markedDate !== todayDate) {
    return {
      allowed: false,
      reason: "Members can undo their own marking on the same day only.",
    };
  }
  return { allowed: true };
}
