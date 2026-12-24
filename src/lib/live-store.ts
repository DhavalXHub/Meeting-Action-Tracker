"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Store } from "./store";
import type { Profile } from "./types";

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

async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession();
  if (!data.session) throw new Error("Your session has ended. Sign in again.");
  const res = await fetch(`/api/${path}`, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Error("Could not reach the server. Check your connection and try again.");
  });
  if (res.status === 204) return undefined as T;
  const reply = await res.json().catch(() => null);
  if (!res.ok) throw new Error(reply?.error ?? `The request failed (${res.status}). Try again.`);
  return reply as T;
}

/** Every call goes through our own API with the user's token, so the server and database both check it. */
export function liveStore(me: Profile): Store {
  return {
    mode: "live",
    me,
    listProfiles: () => api("profiles"),
    listMeetings: () => api("meetings"),
    listTasks: () => api("tasks"),
    getNotes: async (id) => (await api<{ original_notes: string }>(`meetings/${id}`)).original_notes,
    extract: (notes, meeting_date) => api("extract", "POST", { notes, meeting_date }),
    createMeeting: async (input) => (await api<{ id: string }>("meetings", "POST", input)).id,
    updateMeeting: (id, patch) => api(`meetings/${id}`, "PATCH", patch),
    deleteMeeting: (id) => api(`meetings/${id}`, "DELETE"),
    updateTask: (id, patch) => api(`tasks/${id}`, "PATCH", patch),
    deleteTask: (id) => api(`tasks/${id}`, "DELETE"),
    setRole: (id, role) => api(`profiles/${id}`, "PATCH", { role }),
  };
}
