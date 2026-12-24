import { z } from "zod";
import { isRealDate } from "./dates";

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

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine(isRealDate, "Invalid date");
const uuid = z.string().uuid();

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

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const sourceText = z.string().trim().max(LIMITS.source).nullish().transform((v) => v ?? "");

/** Shape the LLM must return (validated server-side before anything is shown). */
export const LlmTaskSchema = z.object({
  title: z.string().trim().min(1).max(LIMITS.title),
  description: z.string().trim().max(LIMITS.description).nullish().transform((v) => v ?? ""),
  owner_name: optionalText(120),
  owner_group: optionalText(120),
  deadline: isoDate.nullish().catch(null).transform((v) => v ?? null),
  deadline_text: optionalText(120),
  priority: z.enum(PRIORITIES).catch("medium"),
  source_context: sourceText,
});
const LlmItemSchema = z.object({ text: z.string().trim().min(1).max(LIMITS.item), source_context: sourceText });
export const LlmResponseSchema = z.object({
  tasks: z.array(LlmTaskSchema).max(LIMITS.maxTasks),
  decisions: z.array(LlmItemSchema).max(LIMITS.maxTasks).default([]),
  questions: z.array(LlmItemSchema).max(LIMITS.maxTasks).default([]),
  summary: z.string().trim().max(LIMITS.summary).nullish().transform((v) => v ?? ""),
});

export type ReviewFlag = "missing_owner" | "missing_deadline" | "ambiguous_deadline" | "check_deadline" | "source_not_found";
export type ExtractedTask = z.infer<typeof LlmTaskSchema> & { flags: ReviewFlag[] };
export type ExtractedItem = { kind: ItemKind; body: string; source_context: string; in_notes: boolean };
/** Everything one reading of the notes gives, before a person has checked it. */
export type Reading = { tasks: ExtractedTask[]; items: ExtractedItem[]; summary: string };

export const ExtractRequestSchema = z.object({
  notes: z.string().trim().min(1, "Meeting notes are empty").max(LIMITS.notes, "Notes are too long (max 50,000 characters)"),
  meeting_date: isoDate,
  day_first: z.boolean().default(true),
});

const ownerId = uuid.nullable();
const helpers = z.string().trim().max(300);
const checklist = z.array(z.object({ text: z.string().trim().min(1).max(200), done: z.boolean() }).strict()).max(LIMITS.checklist);
export type ChecklistItem = z.infer<typeof checklist>[number];

/** A task a person approved, ready to save. */
export const ApprovedTaskSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(LIMITS.title),
  description: z.string().trim().max(LIMITS.description).default(""),
  owner_id: ownerId,
  owner_name: z.string().trim().max(120).nullable(),
  helpers: helpers.default(""),
  deadline: isoDate.nullable(),
  priority: z.enum(PRIORITIES),
  source_context: z.string().max(LIMITS.source).default(""),
  /** Set when this is an open task that came up again. */
  update_id: uuid.nullable().default(null),
});
export const ApprovedItemSchema = z.object({
  kind: z.enum(["decision", "question"]),
  body: z.string().trim().min(1, "Decisions and questions cannot be empty").max(LIMITS.item),
  source_context: z.string().max(LIMITS.source).default(""),
});
export const AddToMeetingSchema = z.object({ tasks: z.array(ApprovedTaskSchema).max(LIMITS.maxTasks), items: z.array(ApprovedItemSchema).max(100) });
const meetingFields = {
  title: z.string().trim().min(1, "Meeting title is required").max(LIMITS.meetingTitle),
  meeting_date: isoDate,
  summary: z.string().trim().max(LIMITS.summary),
  notes_access: z.enum(NOTES_ACCESS),
  people: z.array(uuid).max(500),
};
export const SaveMeetingSchema = AddToMeetingSchema.extend({
  ...meetingFields,
  /** Chosen in the browser, so that sending the same meeting twice saves it once. */
  id: uuid,
  original_notes: z.string().max(LIMITS.notes),
  extracted_by: z.string().max(120).default(""),
});
export const MeetingPatchSchema = z.object({ ...meetingFields, archived: z.boolean() }).partial().strict();

const taskFields = {
  title: z.string().trim().min(1, "Task title is required").max(LIMITS.title),
  description: z.string().trim().max(LIMITS.description),
  owner_id: ownerId,
  owner_name: z.string().trim().max(120).nullable(),
  helpers,
  deadline: isoDate.nullable(),
  priority: z.enum(PRIORITIES),
  checklist,
};
export const NewTaskSchema = z.object(taskFields).partial().required({ title: true }).strict();
export const TaskPatchSchema = z
  .object({ ...taskFields, status: z.enum(STATUSES), blocked_reason: z.string().trim().max(LIMITS.reason), accepted: z.boolean() })
  .partial()
  .strict()
  .refine((p) => p.status !== "blocked" || p.blocked_reason, "Say what is blocking this task");

export const CommentSchema = z.object({ body: z.string().trim().min(1, "Write a comment first").max(LIMITS.comment) });
export const RequestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("new_date"), new_deadline: isoDate, reason: z.string().trim().min(1, "Give a reason").max(LIMITS.reason) }),
  z.object({ kind: z.literal("not_mine"), reason: z.string().trim().min(1, "Give a reason").max(LIMITS.reason) }),
]);
export const ItemPatchSchema = z.object({ body: ApprovedItemSchema.shape.body, answer: z.string().trim().max(1000) }).partial().strict();
export const InviteSchema = z.object({ role: z.enum(["admin", "member"]), email: z.email("That email address is not valid").nullable(), days: z.number().int().min(1).max(30) });
export const PersonPatchSchema = z
  .object({ role: z.enum(ROLES), other_names: z.array(z.string().trim().min(1).max(60)).max(10) })
  .partial()
  .strict();
export const WorkspaceSchema = z.object({ name: z.string().trim().min(1, "Give the workspace a name").max(LIMITS.workspaceName) });
export const WorkspacePatchSchema = WorkspaceSchema.extend({ day_first: z.boolean() }).partial().strict();
export const AccountPatchSchema = z.object({ full_name: z.string().trim().min(1, "Enter your name").max(LIMITS.name), time_zone: z.string().max(64) }).partial().strict();
export const ShareSchema = z.object({ include_notes: z.boolean(), days: z.number().int().min(1).max(90) });
export const TokenSchema = z.object({ token: z.string().regex(/^[0-9a-f]{64}$/, "This link is not complete") });

export type SaveMeetingInput = z.input<typeof SaveMeetingSchema>;
export type AddToMeetingInput = z.input<typeof AddToMeetingSchema>;
export type MeetingPatch = z.infer<typeof MeetingPatchSchema>;
export type NewTask = z.infer<typeof NewTaskSchema>;
export type TaskPatch = z.infer<typeof TaskPatchSchema>;
export type ChangeRequest = z.infer<typeof RequestSchema>;
export type ItemPatch = z.infer<typeof ItemPatchSchema>;
export type InviteInput = z.infer<typeof InviteSchema>;
export type PersonPatch = z.infer<typeof PersonPatchSchema>;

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
