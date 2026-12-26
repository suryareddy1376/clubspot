import type { ActivityAction } from "./log-activity";

const ACTION_LABELS: Record<ActivityAction, string> = {
  "profile.viewed": "Viewed profile",
  "profile.updated": "Updated profile",
  "event.viewed": "Viewed event",
  "event.created": "Created event",
  "event.updated": "Updated event",
  "event.deleted": "Deleted event",
  "participant.enrolled": "Enrolled participant",
  "participant.removed": "Removed participant from event",
  "participants.imported": "Imported participants",
  "participant.updated": "Updated participant",
  "participant.deleted": "Deleted participant",
  "participant.bulk_deleted": "Bulk deleted participants",
  "attendance.marked": "Marked attendance",
  "marks.updated": "Updated marks",
  "file.uploaded": "Uploaded file",
  "file.updated": "Updated file",
  "file.downloaded": "Downloaded file",
  "file.deleted": "Deleted file",
  "volunteer.added": "Added volunteer",
  "volunteer.updated": "Updated volunteer",
  "volunteer.removed": "Removed volunteer",
  "round.created": "Created round",
  "round.deleted": "Deleted round",
  "round_marks.updated": "Updated round marks",
  "member.created": "Created member",
  "member.updated": "Updated member",
  "member.deactivated": "Deactivated member",
  "search.executed": "Searched directory",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidString(value: string | null | undefined): boolean {
  if (!value) return false;
  return UUID_REGEX.test(value.trim());
}

/** Formats internal activity action keys into concise human-readable labels. */
export function formatActivityActionLabel(action: string): string {
  const mapped = ACTION_LABELS[action as ActivityAction];
  if (mapped) return mapped;
  const cleaned = action.replace(/[._]+/g, " ").trim().toLowerCase();
  if (!cleaned) return "Activity";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}
