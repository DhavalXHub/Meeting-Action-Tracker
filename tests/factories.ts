import type { Meeting, MeetingItem, Task } from "../src/lib/types";

export const makeTask = (over: Partial<Task> = {}): Task => ({
  id: "1", meeting_id: "m1", title: "Send budget", description: "", owner_id: null, owner_name: null, helpers: "", deadline: null, date_changes: 0, priority: "medium", status: "pending", blocked_reason: "",
  checklist: [], source_context: "", accepted_at: null, completed_at: null, created_by: null, created_at: "2026-12-01T06:00:00Z", updated_at: "2026-12-01T06:00:00Z", ...over,
});
export const makeMeeting = (over: Partial<Meeting> = {}): Meeting => ({
  id: "m1", title: "Sync", meeting_date: "2026-12-16", summary: "", notes_access: "admins", archived_at: null, extracted_by: null, created_by: null, created_at: "2026-12-16T06:00:00Z", ...over,
});
export const makeItem = (over: Partial<MeetingItem> = {}): MeetingItem => ({ id: "i1", meeting_id: "m1", kind: "question", body: "Who hosts?", source_context: "", answer: "", created_at: "2026-12-16T06:00:00Z", ...over });
