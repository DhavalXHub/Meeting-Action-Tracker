import { z } from "zod";
import { isRealDate } from "./dates";

export const STATUSES = ["pending", "in_progress", "completed"] as const;
export const PRIORITIES = ["low", "medium", "high"] as const;
export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Role = "admin" | "employee";

export const STATUS_LABEL: Record<Status, string> = {
  pending: "Pending",
  in_progress: "In progress",
  completed: "Completed",
};

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine(isRealDate, "Invalid date");

export const LIMITS = {
  notes: 50_000,
  title: 300,
  description: 2_000,
  meetingTitle: 200,
  uploadBytes: 5_000_000,
  maxTasks: 50,
};

/** Shape the LLM must return (validated server-side before anything is shown). */
export const LlmTaskSchema = z.object({
  title: z.string().trim().min(1).max(LIMITS.title),
  description: z.string().trim().max(LIMITS.description).nullish().transform((v) => v ?? ""),
  owner_name: z.string().trim().max(120).nullish().transform((v) => (v ? v : null)),
  owner_group: z.string().trim().max(120).nullish().transform((v) => (v ? v : null)),
  deadline: isoDate.nullish().catch(null).transform((v) => v ?? null),
  deadline_text: z.string().trim().max(120).nullish().transform((v) => (v ? v : null)),
  priority: z.enum(PRIORITIES).catch("medium"),
  source_context: z.string().trim().max(1000).nullish().transform((v) => v ?? ""),
  status: z.literal("pending").catch("pending"),
});
export const LlmResponseSchema = z.object({ tasks: z.array(LlmTaskSchema).max(LIMITS.maxTasks) });

export type ReviewFlag = "missing_owner" | "missing_deadline" | "ambiguous_deadline" | "check_deadline" | "source_not_found";
export type ExtractedTask = z.infer<typeof LlmTaskSchema> & { flags: ReviewFlag[] };

export const ExtractRequestSchema = z.object({
  notes: z.string().trim().min(1, "Meeting notes are empty").max(LIMITS.notes, "Notes are too long (max 50,000 characters)"),
  meeting_date: isoDate,
});

/** Task as approved by an admin, ready to persist. */
export const ApprovedTaskSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(LIMITS.title),
  description: z.string().trim().max(LIMITS.description).default(""),
  owner_id: z.string().uuid().nullable(),
  owner_name: z.string().trim().max(120).nullable(),
  deadline: isoDate.nullable(),
  priority: z.enum(PRIORITIES),
  source_context: z.string().max(1000).default(""),
});
export const CreateMeetingSchema = z.object({
  title: z.string().trim().min(1, "Meeting title is required").max(LIMITS.meetingTitle),
  meeting_date: isoDate,
  original_notes: z.string().max(LIMITS.notes),
  tasks: z.array(ApprovedTaskSchema).max(LIMITS.maxTasks),
});
export type CreateMeetingInput = z.infer<typeof CreateMeetingSchema>;

export const MeetingPatchSchema = z
  .object({ title: z.string().trim().min(1, "Meeting title is required").max(LIMITS.meetingTitle), meeting_date: isoDate })
  .partial()
  .strict();
export type MeetingPatch = z.infer<typeof MeetingPatchSchema>;

export const RolePatchSchema = z.object({ role: z.enum(["admin", "employee"]) }).strict();

export const TaskPatchSchema = z
  .object({
    title: z.string().trim().min(1).max(LIMITS.title),
    description: z.string().trim().max(LIMITS.description),
    owner_id: z.string().uuid().nullable(),
    owner_name: z.string().trim().max(120).nullable(),
    deadline: isoDate.nullable(),
    priority: z.enum(PRIORITIES),
    status: z.enum(STATUSES),
  })
  .partial()
  .strict();
export type TaskPatch = z.infer<typeof TaskPatchSchema>;

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  created_at?: string;
}
export interface Meeting {
  id: string;
  title: string;
  meeting_date: string;
  created_by: string | null;
  created_at: string;
}
export interface Task {
  id: string;
  meeting_id: string;
  title: string;
  description: string;
  owner_id: string | null;
  owner_name: string | null;
  deadline: string | null;
  priority: Priority;
  status: Status;
  source_context: string;
  created_at: string;
  updated_at: string;
}
