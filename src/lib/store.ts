import type { CreateMeetingInput, ExtractedTask, Meeting, MeetingPatch, Profile, Role, Task, TaskPatch } from "./types";

export type Engine = "gemini" | "gemini-saved" | "rule-based";
export type Extraction = { tasks: ExtractedTask[]; possible: ExtractedTask[]; engine: Engine; warning?: string };

/** Everything the screens need. The live app and the demo each provide one. */
export interface Store {
  mode: "demo" | "live";
  me: Profile;
  listProfiles(): Promise<Profile[]>;
  listMeetings(): Promise<Meeting[]>;
  listTasks(): Promise<Task[]>;
  /** The original notes of one meeting. Admins only. */
  getNotes(meetingId: string): Promise<string>;
  extract(notes: string, meetingDate: string): Promise<Extraction>;
  /** Returns the id of the new meeting. */
  createMeeting(input: CreateMeetingInput): Promise<string>;
  updateMeeting(id: string, patch: MeetingPatch): Promise<void>;
  /** Also deletes the meeting's tasks. */
  deleteMeeting(id: string): Promise<void>;
  updateTask(id: string, patch: TaskPatch): Promise<void>;
  deleteTask(id: string): Promise<void>;
  setRole(profileId: string, role: Role): Promise<void>;
}
