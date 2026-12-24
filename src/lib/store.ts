import type {
  AddToMeetingInput, ChangeRequest, Comment, ExtractedTask, ItemPatch, Meeting, MeetingItem, MeetingPatch, NewTask, Notification, PersonPatch, Profile, Reading,
  SaveMeetingInput, SearchResult, Task, TaskEvent, TaskPatch, TaskRequest, Workspace,
} from "./types";

export type Engine = "gemini" | "groq" | "gemini-saved" | "rule-based";
export type Extraction = Reading & {
  /** Sentences the simple rules read as tasks but the AI left out. */
  possible: ExtractedTask[];
  engine: Engine;
  /** Engine, model and prompt version, saved with the meeting so results can be compared later. */
  extracted_by: string;
  warning?: string;
};

export type Data = { profiles: Profile[]; meetings: Meeting[]; items: MeetingItem[]; tasks: Task[]; requests: TaskRequest[]; notifications: Notification[] };
/** `notes` is null when this person may not read them. */
export type MeetingDetail = { notes: string | null; people: string[] };

/** Everything the screens need. The live app and the demo each provide one. */
export interface Store {
  mode: "demo" | "live";
  me: Profile;
  workspace: Workspace;
  load(): Promise<Data>;
  extract(notes: string, meetingDate: string): Promise<Extraction>;

  meetingDetail(id: string): Promise<MeetingDetail>;
  saveMeeting(input: SaveMeetingInput): Promise<void>;
  addToMeeting(id: string, input: AddToMeetingInput): Promise<void>;
  updateMeeting(id: string, patch: MeetingPatch): Promise<void>;
  /** Also deletes the meeting's tasks, decisions and questions. */
  deleteMeeting(id: string): Promise<void>;
  updateItem(id: string, patch: ItemPatch): Promise<void>;
  deleteItem(id: string): Promise<void>;

  createTask(task: NewTask): Promise<void>;
  updateTask(id: string, patch: TaskPatch): Promise<void>;
  deleteTask(id: string): Promise<void>;
  taskDetail(id: string): Promise<{ comments: Comment[]; events: TaskEvent[] }>;
  addComment(taskId: string, body: string): Promise<void>;
  deleteComment(id: string): Promise<void>;
  askForChange(taskId: string, request: ChangeRequest): Promise<void>;
  answerRequest(id: string, approve: boolean): Promise<void>;

  updatePerson(id: string, patch: PersonPatch): Promise<void>;
  /** Open tasks go to `handTo`, or become unassigned. */
  removePerson(id: string, handTo: string | null): Promise<void>;
  markRead(): Promise<void>;
  search(query: string): Promise<SearchResult[]>;
  loadDraft(): Promise<unknown>;
  /** Null deletes the draft. */
  saveDraft(data: unknown): Promise<void>;
}
