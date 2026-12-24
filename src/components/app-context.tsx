"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Store } from "@/lib/store";
import { todayIso } from "@/lib/tasks";
import { STATUS_LABEL, type Meeting, type Profile, type Status, type Task, type TaskPatch } from "@/lib/types";
import { Button, useNotify } from "./ui";

type Data = { profiles: Profile[]; meetings: Meeting[]; tasks: Task[] };
type App = Data & {
  store: Store;
  me: Profile;
  isAdmin: boolean;
  today: string;
  /** Turns "/tasks" into the right address for the live app or the demo. */
  href: (path: string) => string;
  refresh: () => Promise<void>;
  ownerOf: (t: Task) => string;
  meetingOf: (t: Task) => string;
  /** Shows the change at once and puts the old value back if saving fails. */
  updateTask: (t: Task, patch: TaskPatch) => Promise<boolean>;
  setStatus: (t: Task, status: Status) => Promise<void>;
};

const AppContext = createContext<App | null>(null);
export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp needs an AppProvider");
  return app;
}

export function AppProvider({ store, base, children }: { store: Store; base: string; children: ReactNode }) {
  const notify = useNotify();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [profiles, meetings, tasks] = await Promise.all([store.listProfiles(), store.listMeetings(), store.listTasks()]);
      setData({ profiles, meetings, tasks });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your data could not be loaded.");
    }
  }, [store]);

  useEffect(() => {
    // State changes only after the requests finish.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const app = useMemo<App | null>(() => {
    if (!data) return null;
    const people = new Map(data.profiles.map((p) => [p.id, p.full_name]));
    const titles = new Map(data.meetings.map((m) => [m.id, m.title]));
    const updateTask = async (t: Task, patch: TaskPatch) => {
      const replace = (change: Partial<Task>) => setData((d) => d && { ...d, tasks: d.tasks.map((x) => (x.id === t.id ? { ...x, ...change } : x)) });
      replace({ ...patch, updated_at: new Date().toISOString() });
      try {
        await store.updateTask(t.id, patch);
        return true;
      } catch (e) {
        replace(t);
        notify.failed(e);
        return false;
      }
    };
    return {
      ...data,
      store,
      me: store.me,
      isAdmin: store.me.role === "admin",
      today: todayIso(),
      href: (path) => (base + path).replace(/(.)\/$/, "$1"),
      refresh,
      ownerOf: (t) => (t.owner_id ? (people.get(t.owner_id) ?? "Former member") : t.owner_name ? `Unassigned (${t.owner_name})` : "Unassigned"),
      meetingOf: (t) => titles.get(t.meeting_id) ?? "Deleted meeting",
      updateTask,
      setStatus: async (t, status) => {
        if (await updateTask(t, { status })) notify.done(`${STATUS_LABEL[status]}: ${t.title}`, { label: "Undo", run: () => void updateTask({ ...t, status }, { status: t.status }) });
      },
    };
  }, [data, store, base, refresh, notify]);

  if (!app)
    return error ? (
      <div className="py-16">
        <p className="font-medium">Your data could not be loaded</p>
        <p className="mt-1 text-muted">{error}</p>
        <Button className="mt-4" onClick={() => void refresh()}>
          Try again
        </Button>
      </div>
    ) : (
      <p role="status" className="py-16 text-muted">
        Loading your meetings and tasks
      </p>
    );
  return <AppContext.Provider value={app}>{children}</AppContext.Provider>;
}
