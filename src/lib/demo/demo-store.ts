"use client";
import { leftOut, postProcess } from "../checks";
import { heuristicExtract } from "../heuristic";
import type { Extraction, Store } from "../store";
import type { Profile } from "../types";
import { SAMPLE_NOTES, SAMPLE_REPLY } from "./sample";
import { seedDemo, type DemoData } from "./seed";

// The demo lives in this browser's storage and never calls the server. Its role checks only
// show how the app behaves; the live app enforces them in the API and the database.
const KEY = "mat-demo-v3";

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
  if (notes.trim() !== SAMPLE_NOTES) return { tasks: ruleBased, possible: [], engine: "rule-based" };
  const tasks = postProcess(SAMPLE_REPLY, notes, meetingDate);
  return { tasks, possible: leftOut(tasks, ruleBased), engine: "gemini-saved" };
}

export function demoStore(me: Profile): Store {
  const isAdmin = me.role === "admin";
  const change = (edit: (data: DemoData) => void, allowed = isAdmin) => {
    if (!allowed) throw new Error("You do not have permission to do this");
    const data = load();
    edit(data);
    save(data);
  };
  const find = <T extends { id: string }>(list: T[], id: string): T => {
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error("This item no longer exists");
    return item;
  };
  const myTasks = (data: DemoData) => (isAdmin ? data.tasks : data.tasks.filter((t) => t.owner_id === me.id));

  return {
    mode: "demo",
    me,
    listProfiles: async () => load().profiles.filter((p) => isAdmin || p.id === me.id),
    listTasks: async () => myTasks(load()),
    listMeetings: async () => {
      const data = load();
      const visible = new Set(myTasks(data).map((t) => t.meeting_id));
      return data.meetings
        .filter((m) => isAdmin || visible.has(m.id))
        .map((m) => ({ id: m.id, title: m.title, meeting_date: m.meeting_date, created_by: m.created_by, created_at: m.created_at }))
        .sort((a, b) => b.meeting_date.localeCompare(a.meeting_date));
    },
    getNotes: async (id) => {
      if (!isAdmin) throw new Error("You do not have permission to do this");
      return find(load().meetings, id).original_notes;
    },
    extract: async (notes, meetingDate) => extract(notes, meetingDate),
    createMeeting: async ({ tasks, ...meeting }) => {
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      change((data) => {
        data.meetings.unshift({ ...meeting, id, created_by: me.id, created_at: now });
        data.tasks.unshift(...tasks.map((t) => ({ ...t, id: crypto.randomUUID(), meeting_id: id, status: "pending" as const, created_at: now, updated_at: now })));
      });
      return id;
    },
    updateMeeting: async (id, patch) => change((data) => Object.assign(find(data.meetings, id), patch)),
    deleteMeeting: async (id) =>
      change((data) => {
        data.meetings = data.meetings.filter((m) => m.id !== id);
        data.tasks = data.tasks.filter((t) => t.meeting_id !== id);
      }),
    updateTask: async (id, patch) => {
      const own = find(load().tasks, id).owner_id === me.id && Object.keys(patch).every((k) => k === "status");
      change((data) => Object.assign(find(data.tasks, id), patch, { updated_at: new Date().toISOString() }), isAdmin || own);
    },
    deleteTask: async (id) => change((data) => (data.tasks = data.tasks.filter((t) => t.id !== id))),
    setRole: async (id, role) =>
      change((data) => {
        if (role !== "admin" && !data.profiles.some((p) => p.role === "admin" && p.id !== id)) throw new Error("At least one admin is required");
        find(data.profiles, id).role = role;
      }),
  };
}
