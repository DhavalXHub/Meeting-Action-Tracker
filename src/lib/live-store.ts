"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Data, Store } from "./store";
import { TASK_PAGE } from "./tasks";
import type { Invitation, InviteInput, Profile, ShareLink, SharedRecap, Task, Workspace } from "./types";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const supabaseReady = Boolean(URL_ && ANON);

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  client ??= createClient(URL_!, ANON!);
  return client;
}

/** Whether "Continue with Google" is switched on in Supabase. */
export async function googleEnabled(): Promise<boolean> {
  const res = await fetch(`${URL_}/auth/v1/settings`, { headers: { apikey: ANON! } }).catch(() => null);
  return res?.ok ? Boolean((await res.json()).external?.google) : false;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Options = { body?: unknown; workspace?: string; open?: boolean };
/** Slightly longer than the server may take, so a dead connection does not hold up saving for ever. */
const WAIT_MS = 70_000;
/** Calls our own API with the user's token, so the server and the database both check every request. */
async function api<T>(method: string, path: string, { body, workspace, open }: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (!open) {
    const { data } = await supabase().auth.getSession();
    if (!data.session) throw new ApiError(401, "Your session has ended. Sign in again.");
    headers.authorization = `Bearer ${data.session.access_token}`;
  }
  if (workspace) headers["x-workspace"] = workspace;
  if (!(body instanceof Blob)) headers["content-type"] = "application/json";
  const res = await fetch(`/api/${path}`, { method, headers, body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body), signal: AbortSignal.timeout(WAIT_MS) }).catch(() => {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  });
  if (res.status === 204) return undefined as T;
  const reply = await res.json().catch(() => {
    // Half an answer must not pass for "nothing there".
    if (res.ok) throw new ApiError(0, "The answer did not arrive in full. Try again.");
    return null;
  });
  if (!res.ok) throw new ApiError(res.status, reply?.error ?? `The request failed (${res.status}). Try again.`);
  return reply as T;
}

export type Account = { id: string; full_name: string; email: string; time_zone: string };

/** What a signed-in person can do outside any one workspace. */
export const account = {
  load: () => api<Account | null>("GET", "account"),
  update: (patch: Partial<Pick<Account, "full_name" | "time_zone">>) => api<void>("PATCH", "account", { body: patch }),
  remove: () => api<void>("DELETE", "account"),
  calendarOn: async () => (await api<{ on: boolean }>("GET", "calendar")).on,
  createCalendar: async () => (await api<{ token: string }>("POST", "calendar")).token,
  removeCalendar: () => api<void>("DELETE", "calendar"),
  workspaces: () => api<Workspace[]>("GET", "workspaces"),
  createWorkspace: async (name: string) => (await api<{ id: string }>("POST", "workspaces", { body: { name } })).id,
  updateWorkspace: (id: string, patch: Partial<Pick<Workspace, "name" | "day_first">>) => api<void>("PATCH", `workspaces/${id}`, { body: patch }),
  deleteWorkspace: (id: string, name: string) => api<void>("DELETE", `workspaces/${id}`, { body: { name } }),
  acceptInvitation: async (token: string) => (await api<{ workspace: string }>("POST", "invitations/accept", { body: { token } })).workspace,
};

/** Links that work without an account. */
export const previewInvitation = (token: string) => api<{ workspace: string; role: string; for_address: boolean }>("POST", "invitations/preview", { body: { token }, open: true });
export const readRecap = (token: string) => api<SharedRecap>("POST", "recap", { body: { token }, open: true });

export type LiveStore = Store & {
  invitations(): Promise<Invitation[]>;
  /** Returns the secret part of the link, which cannot be shown again. */
  invite(input: InviteInput): Promise<string>;
  cancelInvitation(id: string): Promise<void>;
  shareLinks(meetingId: string): Promise<ShareLink[]>;
  createShareLink(meetingId: string, includeNotes: boolean, days: number): Promise<string>;
  cancelShareLink(id: string): Promise<void>;
  transcribe(audio: Blob): Promise<string>;
};
export const isLive = (store: Store): store is LiveStore => store.mode === "live";

export function liveStore(me: Profile, workspace: Workspace): LiveStore {
  const call = <T>(method: string, path: string, body?: unknown) => api<T>(method, path, { body, workspace: workspace.id });
  const allTasks = async () => {
    const tasks: Task[] = [];
    for (let page = 0; ; page++) {
      const part = await call<Task[]>("GET", `tasks?from=${page * TASK_PAGE}`);
      tasks.push(...part);
      if (part.length < TASK_PAGE) return tasks;
    }
  };
  return {
    mode: "live",
    me,
    workspace,
    load: async () => {
      const [rest, tasks] = await Promise.all([call<Omit<Data, "tasks">>("GET", "data"), allTasks()]);
      return { ...rest, tasks };
    },
    extract: (notes, meeting_date) => call("POST", "extract", { notes, meeting_date, day_first: workspace.day_first }),
    meetingDetail: (id) => call("GET", `meetings/${id}`),
    saveMeeting: async (input) => void (await call("POST", "meetings", input)),
    addToMeeting: (id, input) => call("POST", `meetings/${id}/add`, input),
    updateMeeting: (id, patch) => call("PATCH", `meetings/${id}`, patch),
    deleteMeeting: (id) => call("DELETE", `meetings/${id}`),
    updateItem: (id, patch) => call("PATCH", `items/${id}`, patch),
    deleteItem: (id) => call("DELETE", `items/${id}`),
    createTask: async (task) => void (await call("POST", "tasks", task)),
    updateTask: (id, patch) => call("PATCH", `tasks/${id}`, patch),
    deleteTask: (id) => call("DELETE", `tasks/${id}`),
    taskDetail: (id) => call("GET", `tasks/${id}`),
    addComment: (id, body) => call("POST", `tasks/${id}/comments`, { body }),
    deleteComment: (id) => call("DELETE", `comments/${id}`),
    askForChange: (id, request) => call("POST", `tasks/${id}/requests`, request),
    answerRequest: (id, approve) => call("POST", `requests/${id}`, { approve }),
    updatePerson: (id, patch) => call("PATCH", `people/${id}`, patch),
    removePerson: (id, hand_to) => call("DELETE", `people/${id}`, { hand_to }),
    markRead: () => call("POST", "notifications"),
    search: (query) => call("POST", "search", { query }),
    loadDraft: () => call("GET", "draft"),
    saveDraft: (data) => (data === null ? call("DELETE", "draft") : call("PUT", "draft", data)),
    invitations: () => call("GET", "invitations"),
    invite: async (input) => (await call<{ token: string }>("POST", "invitations", input)).token,
    cancelInvitation: (id) => call("DELETE", `invitations/${id}`),
    shareLinks: (id) => call("GET", `meetings/${id}/links`),
    createShareLink: async (id, include_notes, days) => (await call<{ token: string }>("POST", `meetings/${id}/links`, { include_notes, days })).token,
    cancelShareLink: (id) => call("DELETE", `links/${id}`),
    transcribe: async (audio) => (await call<{ text: string }>("POST", "transcribe", audio)).text,
  };
}
