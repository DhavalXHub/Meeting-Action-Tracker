"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutDashboard, CalendarDays, ListChecks, UserCheck, Settings, Plus, LogOut, ClipboardList, Loader2, Menu } from "lucide-react";
import { demoStore, isSupabaseMode, remoteStore, supabase, DEMO_PROFILES, type Store } from "@/lib/client-store";
import type { Meeting, Profile, Task } from "@/lib/types";
import { Button, cx, ToastProvider } from "./ui";
import { LOCAL_DEMO } from "@/lib/mode";
import { AuthScreen } from "./AuthScreen";
import { DemoLogin } from "./DemoLogin";
import { Overview, MeetingsView, TasksView, MyTasksView, SettingsView } from "./views";
import { NewMeeting } from "./NewMeeting";

export type View = "overview" | "new" | "meetings" | "tasks" | "my" | "settings";
export type Data = { profiles: Profile[]; meetings: Meeting[]; tasks: Task[] };

export default function App() {
  return (
    <ToastProvider>
      <Root />
    </ToastProvider>
  );
}

function Root() {
  const [me, setMe] = useState<Profile | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    if (!isSupabaseMode) {
      const saved = localStorage.getItem("mat-demo-user");
      // localStorage is only readable after mount, so this must run in an effect.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMe(DEMO_PROFILES.find((p) => p.id === saved) ?? null); // no saved choice -> show the demo account picker
      setBooting(false);
      return;
    }
    const client = supabase();
    const loadProfile = async (uid: string | undefined) => {
      if (!uid) return setMe(null);
      const { data } = await client.from("profiles").select("id, full_name, email, role").eq("id", uid).single();
      setMe((data as Profile) ?? null);
    };
    client.auth.getSession().then(({ data }) => loadProfile(data.session?.user.id).finally(() => setBooting(false)));
    const { data: sub } = client.auth.onAuthStateChange((_e, session) => {
      loadProfile(session?.user.id);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (booting)
    return (
      <div className="flex h-screen items-center justify-center text-zinc-500">
        <Loader2 className="animate-spin" />
      </div>
    );
  const pickDemoUser = (p: Profile) => {
    localStorage.setItem("mat-demo-user", p.id);
    setMe(p);
  };
  if (!me) return isSupabaseMode ? <AuthScreen /> : <DemoLogin onPick={pickDemoUser} />;
  const store = isSupabaseMode ? remoteStore(me) : demoStore(me);
  return (
    <Shell
      key={me.id}
      store={store}
      onSwitchDemoUser={pickDemoUser}
      onDemoSignOut={() => {
        localStorage.removeItem("mat-demo-user");
        setMe(null);
      }}
    />
  );
}

function Shell({ store, onSwitchDemoUser, onDemoSignOut }: { store: Store; onSwitchDemoUser: (p: Profile) => void; onDemoSignOut: () => void }) {
  const me = store.me;
  const isAdmin = me.role === "admin";
  const [view, setView] = useState<View>(isAdmin ? "overview" : "my");
  const [data, setData] = useState<Data>({ profiles: [], meetings: [], tasks: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [profiles, meetings, tasks] = await Promise.all([store.listProfiles(), store.listMeetings(), store.listTasks()]);
      setData({ profiles, meetings, tasks });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id]);
  useEffect(() => {
    // Fetch-on-mount: refresh() only sets state after its awaits resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const nav = useMemo(
    () =>
      [
        { id: "overview", label: "Overview", icon: LayoutDashboard },
        { id: "meetings", label: "Meetings", icon: CalendarDays },
        isAdmin && { id: "tasks", label: "Tasks", icon: ListChecks },
        { id: "my", label: "My Tasks", icon: UserCheck },
        { id: "settings", label: "Settings", icon: Settings },
      ].filter(Boolean) as { id: View; label: string; icon: typeof Settings }[],
    [isAdmin],
  );
  const go = (v: View) => {
    setView(v);
    setNavOpen(false);
  };

  const props = { store, data, refresh, go };
  return (
    <div className="flex min-h-screen bg-zinc-50">
      <aside className={cx("fixed inset-y-0 left-0 z-40 w-60 border-r border-zinc-200 bg-white transition-transform md:static md:translate-x-0", navOpen ? "translate-x-0" : "-translate-x-full")}>
        <div className="flex h-14 items-center gap-2 border-b border-zinc-200 px-4">
          <div className="rounded-md bg-indigo-600 p-1.5 text-white">
            <ClipboardList size={16} />
          </div>
          <span className="text-sm font-semibold text-zinc-900">Action Tracker</span>
        </div>
        <nav className="space-y-0.5 p-3" aria-label="Main">
          {isAdmin && (
            <Button className="mb-3 w-full" onClick={() => go("new")}>
              <Plus size={16} /> New meeting
            </Button>
          )}
          {nav.map((n) => (
            <button
              key={n.id}
              onClick={() => go(n.id)}
              aria-current={view === n.id ? "page" : undefined}
              className={cx(
                "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm",
                view === n.id ? "bg-zinc-100 font-medium text-zinc-900" : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900",
              )}
            >
              <n.icon size={16} /> {n.label}
            </button>
          ))}
        </nav>
        <div className="absolute inset-x-0 bottom-0 border-t border-zinc-200 p-3">
          {store.mode === "demo" ? (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-amber-700">Demo: acting as</span>
              <select
                className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm"
                value={me.id}
                onChange={(e) => onSwitchDemoUser(DEMO_PROFILES.find((p) => p.id === e.target.value)!)}
              >
                {DEMO_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.role})
                  </option>
                ))}
              </select>
              <button onClick={onDemoSignOut} className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-900">
                <LogOut size={12} /> Back to account picker
              </button>
            </label>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-zinc-900">{me.full_name}</p>
                <p className="text-xs capitalize text-zinc-500">{me.role}</p>
              </div>
              <button aria-label="Sign out" onClick={() => supabase().auth.signOut()} className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100">
                <LogOut size={16} />
              </button>
            </div>
          )}
        </div>
      </aside>
      {navOpen && <div className="fixed inset-0 z-30 bg-black/20 md:hidden" onClick={() => setNavOpen(false)} />}

      <main className="min-w-0 flex-1">
        {store.mode === "demo" && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            {LOCAL_DEMO ? (
              <>
                <strong>Local demo mode (development only):</strong> no real login, and data is stored only in this browser. Role switching is for demonstration and is not secure. Production uses Supabase Auth + RLS.
              </>
            ) : (
              <>
                <strong>Demo mode:</strong> Supabase is not configured, so there is no real login and data is stored only in this browser. Role switching is for demonstration and is not secure.
              </>
            )}
          </div>
        )}
        <div className="flex h-14 items-center border-b border-zinc-200 bg-white px-4 md:hidden">
          <button aria-label="Open menu" onClick={() => setNavOpen(true)} className="rounded p-1.5 hover:bg-zinc-100">
            <Menu size={18} />
          </button>
          <span className="ml-2 text-sm font-semibold">Action Tracker</span>
        </div>
        <div className="mx-auto max-w-6xl p-4 md:p-8">
          {error && <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>}
          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-lg bg-zinc-200/60" />
              ))}
            </div>
          ) : view === "overview" ? (
            <Overview {...props} />
          ) : view === "new" && isAdmin ? (
            <NewMeeting {...props} />
          ) : view === "meetings" ? (
            <MeetingsView {...props} />
          ) : view === "tasks" && isAdmin ? (
            <TasksView {...props} />
          ) : view === "my" ? (
            <MyTasksView {...props} />
          ) : (
            <SettingsView {...props} />
          )}
        </div>
      </main>
    </div>
  );
}
