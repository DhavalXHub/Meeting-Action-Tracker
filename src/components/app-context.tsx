"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { newestFirst } from "@/lib/order";
import type { Data, Store } from "@/lib/store";
import { todayIso } from "@/lib/tasks";
import { LIMITS, STATUS_LABEL, type Profile, type Status, type Task, type TaskPatch, type Workspace } from "@/lib/types";
import { Button, Dialog, Field, fieldCls, useNotify } from "./ui";

type App = Data & {
  store: Store;
  me: Profile;
  workspace: Workspace;
  /** Owners and admins. */
  isAdmin: boolean;
  /** Whether recordings can be turned into text on this server. */
  audio: boolean;
  today: string;
  /** Turns "/tasks" into the right address for the live app or the demo. */
  href: (path: string) => string;
  /** Loads everything again and returns it, or null when that failed. */
  refresh: () => Promise<Data | null>;
  /** Runs a change, loads the result and says how it went. Returns whether it worked. */
  act: (run: () => Promise<unknown>, message?: string) => Promise<boolean>;
  ownerOf: (t: Task) => string;
  /** The meeting's title, or null for a task that did not come from one. */
  meetingOf: (t: Task) => string | null;
  /** Shows the change at once and puts the old value back if saving fails. */
  updateTask: (t: Task, patch: TaskPatch) => Promise<boolean>;
  setStatus: (t: Task, status: Status) => Promise<void>;
};
type State = { app: App | null; error: string | null; refresh: () => Promise<Data | null>; signOut?: () => void };

const AppContext = createContext<State | null>(null);
export function useApp(): App {
  const app = useContext(AppContext)?.app;
  if (!app) throw new Error("useApp needs an AppProvider and loaded data");
  return app;
}
/** For the navigation, which is on screen before the data arrives. */
export const useUnread = () => useContext(AppContext)?.app?.notifications.filter((n) => !n.read_at).length ?? 0;

export function AppProvider({ store, base, audio = false, signOut, children }: { store: Store; base: string; audio?: boolean; signOut?: () => void; children: ReactNode }) {
  const notify = useNotify();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<Task | null>(null);

  const loader = useMemo(() => newestFirst(() => store.load()), [store]);
  const refresh = useCallback(async () => {
    try {
      const next = await loader.refresh(setData);
      setError(null);
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your data could not be loaded.");
      return null;
    }
  }, [loader]);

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
    const updateTask = async (t: Task, { accepted, ...patch }: TaskPatch) => {
      const replace = (change: Partial<Task>) => setData((d) => d && { ...d, tasks: d.tasks.map((x) => (x.id === t.id ? { ...x, ...change } : x)) });
      const now = new Date().toISOString();
      const moved = patch.deadline !== undefined && t.deadline !== null && patch.deadline !== t.deadline;
      replace({
        ...patch,
        updated_at: now,
        ...(accepted !== undefined && { accepted_at: accepted ? now : null }),
        ...(patch.status && patch.status !== t.status && { completed_at: patch.status === "completed" ? now : null }),
        ...(moved && { date_changes: t.date_changes + 1 }),
      });
      try {
        await loader.track(store.updateTask(t.id, accepted === undefined ? patch : { ...patch, accepted }));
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
      workspace: store.workspace,
      isAdmin: store.me.role !== "member",
      audio,
      today: todayIso(),
      href: (path) => (base + path).replace(/(.)\/$/, "$1"),
      refresh,
      act: async (run, message) => {
        try {
          await run();
          await refresh();
          if (message) notify.done(message);
          return true;
        } catch (e) {
          notify.failed(e);
          return false;
        }
      },
      ownerOf: (t) => (t.owner_id ? (people.get(t.owner_id) ?? "Former member") : t.owner_name ? (t.status === "completed" ? t.owner_name : `Unassigned (${t.owner_name})`) : "Unassigned"),
      meetingOf: (t) => (t.meeting_id ? (titles.get(t.meeting_id) ?? "A meeting you cannot open") : null),
      updateTask,
      setStatus: async (t, status) => {
        if (status === "blocked") return setBlocking(t);
        if (await updateTask(t, { status, blocked_reason: "" }))
          notify.done(`${STATUS_LABEL[status]}: ${t.title}`, { label: "Undo", run: () => void updateTask({ ...t, status }, { status: t.status, blocked_reason: t.blocked_reason }) });
      },
    };
  }, [data, store, base, audio, refresh, loader, notify]);

  return (
    <AppContext.Provider value={{ app, error, refresh, signOut }}>
      {children}
      {blocking && app && (
        <Dialog title="What is blocking this task?" onClose={() => setBlocking(null)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const reason = String(new FormData(e.currentTarget).get("reason")).trim();
              setBlocking(null);
              void app.updateTask(blocking, { status: "blocked", blocked_reason: reason }).then((saved) => saved && notify.done(`Blocked: ${blocking.title}`));
            }}
          >
            <Field label="Reason" hint="It appears on the next agenda, so others can help.">
              <input name="reason" required pattern=".*\S.*" maxLength={LIMITS.reason} defaultValue={blocking.blocked_reason} className={`${fieldCls} w-full`} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setBlocking(null)}>
                Cancel
              </Button>
              <Button type="submit">Mark as blocked</Button>
            </div>
          </form>
        </Dialog>
      )}
    </AppContext.Provider>
  );
}

/** Shows the page once its data has arrived, or explains why it has not. */
export function Loaded({ children }: { children: ReactNode }) {
  const state = useContext(AppContext);
  if (state?.app) return children;
  if (!state?.error)
    return (
      <p role="status" className="py-16 text-muted">
        Loading your meetings and tasks
      </p>
    );
  return (
    <div className="py-16">
      <h1 className="font-medium">Your data could not be loaded</h1>
      <p className="mt-1 max-w-lg text-muted">{state.error} If the app has not been used for a while, the database may need a minute to wake up.</p>
      <div className="mt-4 flex gap-2">
        <Button onClick={() => void state.refresh()}>Try again</Button>
        {state.signOut && (
          <Button variant="secondary" onClick={state.signOut}>
            Sign in again
          </Button>
        )}
      </div>
    </div>
  );
}
