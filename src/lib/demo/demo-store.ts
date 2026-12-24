"use client";
import { leftOut, normalise, postProcess, postProcessItems } from "../checks";
import { heuristicExtract, heuristicItems } from "../heuristic";
import type { Extraction, Store } from "../store";
import type { AddToMeetingInput, Notification, Profile, SearchResult, Task, TaskPatch, Workspace } from "../types";
import { SAMPLE_ITEMS, SAMPLE_NOTES, SAMPLE_REPLY, SAMPLE_SUMMARY } from "./sample";
import { seedDemo, type DemoData } from "./seed";

// The demo lives in this browser's storage and never calls the server. Its role checks only
// show how the app behaves; the live app enforces them in the API and the database.
const KEY = "mat-demo-v4";

function load(): DemoData {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    // Unreadable data is replaced by a fresh copy below.
  }
  const data = seedDemo();
  save(data);
  return data;
}
const save = (data: DemoData) => localStorage.setItem(KEY, JSON.stringify(data));
export const resetDemo = () => localStorage.removeItem(KEY);

function extract(notes: string, meetingDate: string): Extraction {
  const ruleBased = postProcess(heuristicExtract(notes, meetingDate), notes, meetingDate);
  if (notes.trim() !== SAMPLE_NOTES) return { items: postProcessItems(heuristicItems(notes), notes), summary: "", tasks: ruleBased, possible: [], engine: "rule-based", extracted_by: "simple rules" };
  const tasks = postProcess(SAMPLE_REPLY, notes, meetingDate);
  return { items: postProcessItems(SAMPLE_ITEMS, notes), summary: SAMPLE_SUMMARY, tasks, possible: leftOut(tasks, ruleBased), engine: "gemini-saved", extracted_by: "saved answer" };
}

/** Lists never carry the notes or who was there, as in the live app. */
function withoutNotes(m: DemoData["meetings"][number]) {
  const listed: Partial<typeof m> = { ...m };
  delete listed.original_notes;
  delete listed.people;
  return listed as Omit<typeof m, "original_notes" | "people">;
}

const now = () => new Date().toISOString();
const DENIED = "You do not have permission to do this";

export function demoStore(me: Profile): Store {
  const manages = me.role !== "member";
  const workspace: Workspace = { id: "demo", name: "Checkout team", role: me.role, day_first: true };
  const change = (edit: (data: DemoData) => void, allowed = manages) => {
    if (!allowed) throw new Error(DENIED);
    const data = load();
    edit(data);
    save(data);
  };
  const find = <T extends { id: string }>(list: T[], id: string): T => {
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error("This item no longer exists");
    return item;
  };
  const myTasks = (data: DemoData) => (manages ? data.tasks : data.tasks.filter((t) => t.owner_id === me.id));
  const myMeetings = (data: DemoData) => {
    const withTask = new Set(myTasks(data).map((t) => t.meeting_id));
    return data.meetings.filter((m) => manages || withTask.has(m.id) || m.people.includes(me.id) || m.notes_access === "workspace");
  };
  const notesOf = (m: DemoData["meetings"][number]) => (manages || m.notes_access === "workspace" || (m.notes_access === "present" && m.people.includes(me.id)) ? m.original_notes : null);

  const tell = (data: DemoData, userId: string | null, task: Task, kind: Notification["kind"]) => {
    if (userId && userId !== me.id) data.notifications.unshift({ id: crypto.randomUUID(), user_id: userId, task_id: task.id, kind, title: task.title, actor_name: me.full_name, about_date: null, read_at: null, created_at: now() });
  };
  const record = (data: DemoData, taskId: string, field: string, old_value: string | null = null, new_value: string | null = null) =>
    data.events.push({ id: Date.now() + data.events.length, task_id: taskId, actor_name: me.full_name, field, old_value, new_value, created_at: now() });
  const nameOf = (data: DemoData, id: string | null) => data.profiles.find((p) => p.id === id)?.full_name ?? null;

  const addTask = (data: DemoData, task: Partial<Task> & { title: string }) => {
    const created: Task = {
      id: crypto.randomUUID(), meeting_id: null, description: "", owner_id: null, owner_name: null, helpers: "", deadline: null, date_changes: 0, priority: "medium", status: "pending", blocked_reason: "",
      checklist: [], source_context: "", accepted_at: null, completed_at: null, created_by: me.id, created_at: now(), updated_at: now(), ...task,
    };
    data.tasks.unshift(created);
    record(data, created.id, "created");
    tell(data, created.owner_id, created, "assigned");
  };
  const patchTask = (data: DemoData, id: string, { accepted, ...patch }: TaskPatch) => {
    const task = find(data.tasks, id);
    const before = { ...task };
    Object.assign(task, patch, { updated_at: now() });
    if (accepted !== undefined) task.accepted_at = accepted ? now() : null;
    if (task.status !== "blocked") task.blocked_reason = "";
    if (task.owner_id) task.owner_name = null;
    if (before.status !== task.status) task.completed_at = task.status === "completed" ? now() : null;
    if (before.deadline && before.deadline !== task.deadline) task.date_changes++;
    for (const field of ["title", "deadline", "priority", "status"] as const) if (before[field] !== task[field]) record(data, id, field, before[field], task[field]);
    if (before.owner_id !== task.owner_id) {
      task.accepted_at = null;
      record(data, id, "owner", nameOf(data, before.owner_id), nameOf(data, task.owner_id));
      tell(data, task.owner_id, task, "assigned");
    }
    if (before.owner_id !== task.owner_id || task.status === "completed") data.requests = data.requests.filter((r) => r.task_id !== id);
  };
  const addApproved = (data: DemoData, meetingId: string, { tasks, items }: AddToMeetingInput) => {
    for (const { update_id, ...t } of tasks) {
      if (!update_id) addTask(data, { ...t, meeting_id: meetingId });
      else {
        patchTask(data, update_id, { ...(t.owner_id && { owner_id: t.owner_id }), ...(t.deadline && { deadline: t.deadline }) });
        data.comments.push({ id: crypto.randomUUID(), task_id: update_id, author_id: me.id, author_name: me.full_name, body: `Raised again in "${find(data.meetings, meetingId).title}": ${t.source_context || t.title}`, created_at: now() });
      }
    }
    data.items.push(...items.map((i) => ({ source_context: "", ...i, id: crypto.randomUUID(), meeting_id: meetingId, answer: "", created_at: now() })));
  };

  return {
    mode: "demo",
    me,
    workspace,
    load: async () => {
      const data = load();
      const meetings = myMeetings(data);
      const ids = new Set(meetings.map((m) => m.id));
      return {
        profiles: data.profiles.map((p) => (manages || p.id === me.id ? p : { ...p, email: null })),
        meetings: meetings.map(withoutNotes).sort((a, b) => b.meeting_date.localeCompare(a.meeting_date)),
        items: data.items.filter((i) => ids.has(i.meeting_id)),
        tasks: myTasks(data),
        requests: data.requests.filter((r) => manages || r.requested_by === me.id),
        notifications: data.notifications.filter((n) => n.user_id === me.id).slice(0, 50),
      };
    },
    extract: async (notes, meetingDate) => extract(notes, meetingDate),
    meetingDetail: async (id) => {
      const meeting = find(myMeetings(load()), id);
      return { notes: notesOf(meeting), people: meeting.people };
    },
    saveMeeting: async ({ tasks, items, extracted_by, ...meeting }) =>
      change((data) => {
        if (data.meetings.some((m) => m.id === meeting.id)) return;
        data.meetings.unshift({ ...meeting, extracted_by: extracted_by || null, archived_at: null, created_by: me.id, created_at: now() });
        addApproved(data, meeting.id, { tasks, items });
        delete data.drafts[me.id];
      }),
    addToMeeting: async (id, input) => change((data) => addApproved(data, id, input)),
    updateMeeting: async (id, { archived, ...patch }) => change((data) => Object.assign(find(data.meetings, id), patch, archived === undefined ? {} : { archived_at: archived ? now() : null })),
    deleteMeeting: async (id) =>
      change((data) => {
        data.meetings = data.meetings.filter((m) => m.id !== id);
        data.items = data.items.filter((i) => i.meeting_id !== id);
        data.tasks = data.tasks.filter((t) => t.meeting_id !== id);
      }),
    updateItem: async (id, patch) => change((data) => Object.assign(find(data.items, id), patch)),
    deleteItem: async (id) => change((data) => (data.items = data.items.filter((i) => i.id !== id))),
    createTask: async (task) => change((data) => addTask(data, task), manages || task.owner_id === me.id),
    updateTask: async (id, patch) => {
      const task = find(load().tasks, id);
      const own = task.owner_id === me.id && Object.keys(patch).every((k) => ["status", "blocked_reason", "checklist", "accepted"].includes(k) || (task.created_by === me.id && !task.meeting_id && k !== "owner_id"));
      change((data) => patchTask(data, id, patch), manages || own);
    },
    deleteTask: async (id) => change((data) => (data.tasks = data.tasks.filter((t) => t.id !== id)), manages || load().tasks.some((t) => t.id === id && t.created_by === me.id && !t.meeting_id)),
    taskDetail: async (id) => {
      const data = load();
      return { comments: data.comments.filter((c) => c.task_id === id), events: data.events.filter((e) => e.task_id === id) };
    },
    addComment: async (taskId, body) =>
      change((data) => {
        const task = find(data.tasks, taskId);
        data.comments.push({ id: crypto.randomUUID(), task_id: taskId, author_id: me.id, author_name: me.full_name, body, created_at: now() });
        for (const id of new Set([task.owner_id, task.created_by])) tell(data, id, task, "comment");
      }, true),
    deleteComment: async (id) => change((data) => (data.comments = data.comments.filter((c) => c.id !== id)), manages || load().comments.some((c) => c.id === id && c.author_id === me.id)),
    askForChange: async (taskId, request) =>
      change((data) => {
        if (data.requests.some((r) => r.task_id === taskId)) throw new Error("This already exists");
        data.requests.push({ id: crypto.randomUUID(), task_id: taskId, new_deadline: null, ...request, requested_by: me.id, created_at: now() });
        for (const p of data.profiles.filter((p) => p.role !== "member")) tell(data, p.id, find(data.tasks, taskId), "request");
      }, load().tasks.some((t) => t.id === taskId && t.owner_id === me.id)),
    answerRequest: async (id, approve) =>
      change((data) => {
        const request = find(data.requests, id);
        data.requests = data.requests.filter((r) => r.id !== id);
        if (approve) patchTask(data, request.task_id, request.kind === "new_date" ? { deadline: request.new_deadline } : { owner_id: null });
        tell(data, request.requested_by, find(data.tasks, request.task_id), approve ? "approved" : "declined");
      }),
    updatePerson: async (id, patch) =>
      change((data) => {
        if (patch.role && patch.role !== "owner" && !data.profiles.some((p) => p.role === "owner" && p.id !== id)) throw new Error("A workspace needs at least one owner");
        Object.assign(find(data.profiles, id), patch);
      }),
    removePerson: async (id, handTo) =>
      change((data) => {
        const person = find(data.profiles, id);
        if (person.role === "owner") throw new Error("A workspace needs at least one owner");
        for (const t of data.tasks.filter((t) => t.owner_id === id)) Object.assign(t, handTo && t.status !== "completed" ? { owner_id: handTo } : { owner_id: null, owner_name: person.full_name });
        data.profiles = data.profiles.filter((p) => p.id !== id);
      }),
    markRead: async () => change((data) => data.notifications.forEach((n) => n.user_id === me.id && (n.read_at ??= now())), true),
    search: async (query) => {
      const data = load();
      const words = normalise(query).trim().split(" ").filter(Boolean);
      const matches = (text: string) => words.length > 0 && words.every((w) => normalise(text).includes(` ${w}`));
      const meetings = myMeetings(data);
      const date = new Map(meetings.map((m) => [m.id, m.meeting_date]));
      const found: SearchResult[] = [
        ...myTasks(data).filter((t) => matches(`${t.title} ${t.description} ${t.source_context}`)).map((t) => ({ kind: "task" as const, id: t.id, meeting_id: t.meeting_id, title: t.title, excerpt: t.source_context, happened_on: t.deadline ?? t.created_at.slice(0, 10) })),
        ...data.items.filter((i) => date.has(i.meeting_id) && matches(`${i.body} ${i.source_context} ${i.answer}`)).map((i) => ({ kind: i.kind, id: i.id, meeting_id: i.meeting_id, title: i.body, excerpt: i.answer || i.source_context, happened_on: date.get(i.meeting_id)! })),
        ...meetings.filter((m) => matches(`${m.title} ${m.summary} ${notesOf(m) ?? ""}`)).map((m) => ({ kind: "meeting" as const, id: m.id, meeting_id: m.id, title: m.title, excerpt: m.summary, happened_on: m.meeting_date })),
      ];
      return found;
    },
    loadDraft: async () => load().drafts[me.id] ?? null,
    saveDraft: async (draft) =>
      change((data) => {
        if (draft === null) delete data.drafts[me.id];
        else data.drafts[me.id] = draft;
      }),
  };
}
