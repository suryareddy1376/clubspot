import type { EventStatus } from "@/lib/types/database";

export function localDateInputValue(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getDefaultEventStatus(
  eventDate: string,
  today = new Date()
): EventStatus {
  const todayValue = localDateInputValue(today);
  if (eventDate > todayValue) return "upcoming";
  if (eventDate < todayValue) return "completed";
  return "ongoing";
}
