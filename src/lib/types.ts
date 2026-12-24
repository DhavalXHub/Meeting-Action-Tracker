import type { z } from "zod";
import type * as schemas from "./schemas";

export const STATUSES = ["pending", "in_progress", "blocked", "completed"] as const;
export const PRIORITIES = ["low", "medium", "high"] as const;
export const ROLES = ["owner", "admin", "member"] as const;
export const NOTES_ACCESS = ["admins", "present", "workspace"] as const;
export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Role = (typeof ROLES)[number];
export type NotesAccess = (typeof NOTES_ACCESS)[number];
export type ItemKind = "decision" | "question";

export const STATUS_LABEL: Record<Status, string> = {
  pending: "Pending",
  in_progress: "In progress",
  blocked: "Blocked",
  completed: "Completed",
};
export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", admin: "Admin", member: "Member" };
export const ACCESS_LABEL: Record<NotesAccess, string> = {
  admins: "Admins only",
  present: "Admins and people who were there",
  workspace: "Everyone in the workspace",
};

export const LIMITS = {
  notes: 50_000,
  title: 300,
  description: 2_000,
  meetingTitle: 200,
  uploadBytes: 5_000_000,
  maxTasks: 50,
  item: 500,
  source: 1_000,
  summary: 2_000,
  comment: 2_000,
  reason: 500,
  name: 120,
  workspaceName: 80,
  checklist: 30,
};

export type ReviewFlag = "missing_owner" | "missing_deadline" | "ambiguous_deadline" | "check_deadline" | "source_not_found";
export type ExtractedTask = z.infer<typeof schemas.LlmTaskSchema> & { flags: ReviewFlag[] };
export type ExtractedItem = { kind: ItemKind; body: string; source_context: string; in_notes: boolean };
/** Everything one reading of the notes gives, before a person has checked it. */
export type Reading = { tasks: ExtractedTask[]; items: ExtractedItem[]; summary: string };

export type ChecklistItem = z.infer<typeof schemas.checklist>[number];
export type SaveMeetingInput = z.input<typeof schemas.SaveMeetingSchema>;
export type AddToMeetingInput = z.input<typeof schemas.AddToMeetingSchema>;
export type MeetingPatch = z.infer<typeof schemas.MeetingPatchSchema>;
export type NewTask = z.infer<typeof schemas.NewTaskSchema>;
export type TaskPatch = z.infer<typeof schemas.TaskPatchSchema>;
export type ChangeRequest = z.infer<typeof schemas.RequestSchema>;
export type ItemPatch = z.infer<typeof schemas.ItemPatchSchema>;
export type InviteInput = z.infer<typeof schemas.InviteSchema>;
export type PersonPatch = z.infer<typeof schemas.PersonPatchSchema>;

export interface Workspace {
  id: string;
  name: string;
  role: Role;
  /** Whether 5/1 means 5 January (true) or 1 May. */
  day_first: boolean;
}
export interface Profile {
  id: string;
  full_name: string;
  /** Members see only their own address. */
  email: string | null;
  role: Role;
  /** Other ways this person is written in notes, such as "Rahul S". */
  other_names: string[];
}
export interface Meeting {
  id: string;
  title: string;
  meeting_date: string;
  summary: string;
  notes_access: NotesAccess;
  archived_at: string | null;
  extracted_by: string | null;
  created_by: string | null;
  created_at: string;
}
export interface MeetingItem {
  id: string;
  meeting_id: string;
  kind: ItemKind;
  body: string;
  source_context: string;
  answer: string;
  created_at: string;
}
export interface Task {
  id: string;
  meeting_id: string | null;
  title: string;
  description: string;
  owner_id: string | null;
  owner_name: string | null;
  helpers: string;
  deadline: string | null;
  date_changes: number;
  priority: Priority;
  status: Status;
  blocked_reason: string;
  checklist: ChecklistItem[];
  source_context: string;
  accepted_at: string | null;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}
export interface TaskRequest {
  id: string;
  task_id: string;
  kind: "new_date" | "not_mine";
  new_deadline: string | null;
  reason: string;
  requested_by: string;
  created_at: string;
}
export interface Comment {
  id: string;
  author_id: string | null;
  author_name: string;
  body: string;
  created_at: string;
}
export interface TaskEvent {
  id: number;
  actor_name: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
}
export interface Notification {
  id: string;
  task_id: string;
  kind: "assigned" | "comment" | "request" | "approved" | "declined" | "due_soon" | "overdue";
  title: string;
  actor_name: string;
  about_date: string | null;
  read_at: string | null;
  created_at: string;
}
export interface Invitation {
  id: string;
  role: Role;
  email: string | null;
  expires_at: string;
  accepted_at: string | null;
}
export interface ShareLink {
  id: string;
  include_notes: boolean;
  expires_at: string;
}
export interface SearchResult {
  kind: "task" | "meeting" | ItemKind;
  id: string;
  meeting_id: string | null;
  title: string;
  /** Matching words sit between the characters U+0002 and U+0003. */
  excerpt: string;
  happened_on: string;
}
export interface SharedRecap {
  title: string;
  meeting_date: string;
  summary: string;
  expires_at: string;
  notes: string | null;
  items: Pick<MeetingItem, "id" | "kind" | "body" | "answer">[];
  tasks: { id: string; title: string; owner: string | null; deadline: string | null; status: Status }[];
}
