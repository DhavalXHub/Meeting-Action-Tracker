import { z } from "zod";
import { isRealDate } from "./dates";
import { LIMITS, NOTES_ACCESS, PRIORITIES, ROLES, STATUSES } from "./types";

// Only the server imports this file, so that visitors do not download the validation library.
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine(isRealDate, "Invalid date");
const uuid = z.string().uuid();

// A model that writes too much must not cost the person the rest of its answer, so its text is cut instead of refused.
const cut = (max: number) => z.string().trim().min(1).transform((v) => v.slice(0, max));
const optionalText = (max: number) => z.string().trim().nullish().transform((v) => v?.slice(0, max) || null);
const textOrEmpty = (max: number) => z.string().trim().nullish().transform((v) => v?.slice(0, max) ?? "");
const sourceText = textOrEmpty(LIMITS.source);
const atMost = <T extends z.ZodType>(item: T, max: number) => z.array(item).transform((list) => list.slice(0, max));

/** Shape the LLM must return (validated server-side before anything is shown). */
export const LlmTaskSchema = z.object({
  title: cut(LIMITS.title),
  description: textOrEmpty(LIMITS.description),
  owner_name: optionalText(120),
  owner_group: optionalText(120),
  deadline: isoDate.nullish().catch(null).transform((v) => v ?? null),
  deadline_text: optionalText(120),
  priority: z.enum(PRIORITIES).catch("medium"),
  source_context: sourceText,
});
const LlmItemSchema = z.object({ text: cut(LIMITS.item), source_context: sourceText });
export const LlmResponseSchema = z.object({
  tasks: atMost(LlmTaskSchema, LIMITS.maxTasks),
  decisions: atMost(LlmItemSchema, LIMITS.maxTasks).default([]),
  questions: atMost(LlmItemSchema, LIMITS.maxTasks).default([]),
  summary: textOrEmpty(LIMITS.summary),
});

export const ExtractRequestSchema = z.object({
  notes: z.string().trim().min(1, "Meeting notes are empty").max(LIMITS.notes, "Notes are too long (max 50,000 characters)"),
  meeting_date: isoDate,
  day_first: z.boolean().default(true),
});

const ownerId = uuid.nullable();
const helpers = z.string().trim().max(300);
export const checklist = z.array(z.object({ text: z.string().trim().min(1).max(200), done: z.boolean() }).strict()).max(LIMITS.checklist);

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
