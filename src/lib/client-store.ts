"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CreateMeetingInput, ExtractedTask, Meeting, Profile, Task, TaskPatch } from "./types";

export type ExtractResponse = { tasks: ExtractedTask[]; engine: string; warning?: string };

export interface Store {
  mode: "demo" | "supabase";
  me: Profile;
  listProfiles(): Promise<Profile[]>;
  listMeetings(): Promise<Meeting[]>;
  listTasks(): Promise<Task[]>;
  extract(notes: string, meetingDate: string): Promise<ExtractResponse>;
  createMeeting(input: CreateMeetingInput): Promise<void>;
  updateTask(id: string, patch: TaskPatch): Promise<Task>;
  deleteTask(id: string): Promise<void>;
}

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const isSupabaseMode = Boolean(URL_ && ANON);

let sb: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!sb) sb = createClient(URL_!, ANON!);
  return sb;
}

async function api<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

/** Production store: every call goes through server routes with the Supabase JWT. */
export function remoteStore(me: Profile): Store {
  const token = async () => {
    const { data } = await supabase().auth.getSession();
    if (!data.session) throw new Error("Session expired. Please sign in again.");
    return data.session.access_token;
  };
  return {
    mode: "supabase",
    me,
    listProfiles: async () => api("/api/profiles", {}, await token()),
    listMeetings: async () => api("/api/meetings", {}, await token()),
    listTasks: async () => api("/api/tasks", {}, await token()),
    extract: async (notes, meeting_date) =>
      api("/api/extract", { method: "POST", body: JSON.stringify({ notes, meeting_date }) }, await token()),
    createMeeting: async (input) => {
      await api("/api/meetings", { method: "POST", body: JSON.stringify(input) }, await token());
    },
    updateTask: async (id, patch) =>
      api(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(patch) }, await token()),
    deleteTask: async (id) => api(`/api/tasks/${id}`, { method: "DELETE" }, await token()),
  };
}

// ---------------- Demo mode (no Supabase configured) ----------------
// Data lives in this browser's localStorage. Role checks here are cosmetic only.
const KEY = "mat-demo-v1";
type DemoDb = { profiles: Profile[]; meetings: Meeting[]; tasks: Task[] };
export const DEMO_PROFILES: Profile[] = [
  { id: "00000000-0000-4000-8000-000000000001", full_name: "Demo Admin", email: "admin@demo.local", role: "admin" },
  { id: "00000000-0000-4000-8000-000000000002", full_name: "Rahul Sharma", email: "rahul@demo.local", role: "employee" },
  { id: "00000000-0000-4000-8000-000000000003", full_name: "Priya Patel", email: "priya@demo.local", role: "employee" },
  { id: "00000000-0000-4000-8000-000000000004", full_name: "Alex Kim", email: "alex@demo.local", role: "employee" },
];
function load(): DemoDb {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { profiles: DEMO_PROFILES, meetings: [], tasks: [] };
}
function save(db: DemoDb) {
  localStorage.setItem(KEY, JSON.stringify(db));
}
export function resetDemo() {
  localStorage.removeItem(KEY);
}

export function demoStore(me: Profile): Store {
  const deny = () => {
    throw new Error("You do not have permission to do this");
  };
  return {
    mode: "demo",
    me,
    listProfiles: async () => load().profiles,
    listMeetings: async () => {
      const db = load();
      if (me.role === "admin") return db.meetings;
      const ids = new Set(db.tasks.filter((t) => t.owner_id === me.id).map((t) => t.meeting_id));
      return db.meetings.filter((m) => ids.has(m.id));
    },
    listTasks: async () => {
      const db = load();
      return me.role === "admin" ? db.tasks : db.tasks.filter((t) => t.owner_id === me.id);
    },
    extract: (notes, meeting_date) => {
      if (me.role !== "admin") deny();
      return api("/api/extract", { method: "POST", body: JSON.stringify({ notes, meeting_date }) });
    },
    createMeeting: async (input) => {
      if (me.role !== "admin") deny();
      const db = load();
      const now = new Date().toISOString();
      const meeting: Meeting = {
        id: crypto.randomUUID(),
        title: input.title,
        meeting_date: input.meeting_date,
        original_notes: input.original_notes,
        created_by: me.id,
        created_at: now,
      };
      db.meetings.unshift(meeting);
      for (const t of input.tasks) {
        db.tasks.unshift({
          ...t,
          id: crypto.randomUUID(),
          meeting_id: meeting.id,
          status: "pending",
          created_at: now,
          updated_at: now,
        });
      }
      save(db);
    },
    updateTask: async (id, patch) => {
      const db = load();
      const t = db.tasks.find((x) => x.id === id);
      if (!t) throw new Error("Task not found");
      if (me.role !== "admin" && (t.owner_id !== me.id || Object.keys(patch).some((k) => k !== "status")))
        throw new Error("Employees can only update the status of their own tasks");
      Object.assign(t, patch, { updated_at: new Date().toISOString() });
      save(db);
      return t;
    },
    deleteTask: async (id) => {
      if (me.role !== "admin") deny();
      const db = load();
      db.tasks = db.tasks.filter((t) => t.id !== id);
      save(db);
    },
  };
}
