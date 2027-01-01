export type MemberRole = "member" | "superior" | "super_admin";

export type EventStatus = "upcoming" | "ongoing" | "completed";

export type EventMode = "individual" | "team";

export type AttendanceActionType =
  | "mark"
  | "undo"
  | "bulk_mark"
  | "superior_override";

export type FileCategory =
  | "letter_pdf"
  | "participant_excel"
  | "marks_excel"
  | "other";

export interface MemberRecord {
  id: string;
  email: string;
  role: MemberRole;
  is_active: boolean;
  full_name: string;
  department: string;
  year_of_study: string;
  about: string;
  skills: string[];
  github_url: string | null;
  linkedin_url: string | null;
  photo_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParticipantRecord {
  id: string;
  reg_no: string;
  full_name: string;
  department: string;
  year_of_study: string;
  email: string;
  phone: string;
  created_at: string;
  updated_at: string;
}

export interface EventRecord {
  id: string;
  name: string;
  event_date: string;
  venue: string;
  description: string;
  status: EventStatus;
  archived_at: string | null;
  default_max_marks: number;
  marks_locked?: boolean;
  share_enabled?: boolean;
  share_token?: string | null;
  event_mode: EventMode;
  team_size_min: number;
  team_size_max: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RegistrationRecord {
  id: string;
  participant_id: string;
  event_id: string;
  attended: boolean;
  team_name: string;
  marked_at: string | null;
  marked_by: string | null;
  created_at: string;
}

export interface EventVolunteerRecord {
  id: string;
  event_id: string;
  member_id: string;
  can_mark_attendance: boolean;
  added_by: string | null;
  created_at: string;
}

export interface EventVolunteerViewItem extends EventVolunteerRecord {
  member_name: string;
  member_email: string;
  member_role: MemberRole;
  member_department: string;
}

export interface EventRoundRecord {
  id: string;
  event_id: string;
  name: string;
  round_order: number;
  max_marks: number;
  created_by: string | null;
  created_at: string;
}

export interface RoundMarkRecord {
  id: string;
  round_id: string;
  event_id: string;
  registration_id: string;
  marks: number;
  max_marks: number;
  remarks: string;
  entered_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventSessionRecord {
  id: string;
  event_id: string;
  name: string;
  session_order: number;
  session_date: string | null;
  attendance_open?: boolean;
  opens_at?: string | null;
  closes_at?: string | null;
  created_by: string | null;
  created_at: string;
}

export interface SessionAttendanceRecord {
  id: string;
  session_id: string;
  event_id: string;
  registration_id: string;
  attended: boolean;
  marked_at: string | null;
  marked_by: string | null;
  marked_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceLogRecord {
  id: string;
  registration_id: string;
  event_id: string;
  participant_id: string;
  previous_attended: boolean;
  new_attended: boolean;
  action_type: AttendanceActionType;
  changed_by: string;
  changed_at: string;
  note: string;
}

export interface EventMarkRecord {
  id: string;
  registration_id: string;
  marks: number;
  max_marks: number;
  remarks: string;
  entered_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConfidentialFileRecord {
  id: string;
  drive_file_id: string;
  drive_web_view_link: string;
  display_name: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  file_category: FileCategory;
  event_id: string | null;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventRosterRow {
  registration_id: string;
  participant_id: string;
  event_id: string;
  reg_no: string;
  full_name: string;
  department: string;
  year_of_study: string;
  email: string;
  phone: string;
  attended: boolean;
  team_name?: string;
  eligibleForMarks?: boolean;
  eligibilitySource?: "present" | "session" | "team" | null;
  marked_at: string | null;
  marked_by: string | null;
  marked_by_name: string | null;
}

export interface EventMarkRow extends EventRosterRow {
  mark_id: string | null;
  marks: number | null;
  max_marks: number;
  remarks: string;
  mark_updated_at: string | null;
}
