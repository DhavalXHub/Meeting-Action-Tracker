"use client";
import { LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { account, type Account, liveStore, supabase, supabaseReady } from "@/lib/live-store";
import { ROLE_LABEL, type Profile, type Workspace } from "@/lib/types";
import { pendingInvitation } from "./join-page";
import { Brand, Shell } from "./shell";
import { Button, buttonCls, fieldCls, ToastProvider } from "./ui";
import { Welcome } from "./welcome";
import { NewWorkspaceForm } from "./workspace-forms";

const CHOSEN = "mat-workspace";
const signOut = () => void supabase().auth.signOut({ scope: "local" });

/** The signed-in user's id, null when signed out, undefined while checking. */
export function useUserId(): string | null | undefined {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null | undefined>(supabaseReady ? undefined : null);
  useEffect(() => {
    if (!supabaseReady) return;
    const { data } = supabase().auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") router.push("/reset-password");
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, [router]);
  return userId;
}

type SignedIn = { userId: string; me: Account; workspaces: Workspace[] };
type Live = { me: Account; workspaces: Workspace[]; reload: () => Promise<void>; open: (workspaceId: string) => void };
const LiveContext = createContext<Live | null>(null);
/** The account and its workspaces. Null in the demo. */
export const useLive = () => useContext(LiveContext);

export function LiveApp({ audio, children }: { audio: boolean; children: ReactNode }) {
  const userId = useUserId();
  const [loaded, setLoaded] = useState<SignedIn | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);

  /** Fails when the account cannot be read, so that whoever changed something can say so. */
  const reload = useCallback(async () => {
    if (!userId) return;
    const [me, workspaces] = await Promise.all([account.load(), account.workspaces()]);
    if (!me) throw new Error("Your profile is missing. Sign out and create the account again, or ask for help.");
    setLoaded({ userId, me, workspaces });
    setError(null);
  }, [userId]);
  const load = useCallback(() => reload().catch((e) => setError(e instanceof Error ? e.message : "Your account could not be loaded.")), [reload]);
  useEffect(() => {
    // State changes only after the requests finish.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const open = useCallback((id: string) => {
    localStorage.setItem(CHOSEN, id);
    setChosen(id);
  }, []);

  const content = () => {
    if (userId === null) return <Welcome />;
    if (userId === undefined || (loaded?.userId !== userId && !error))
      return (
        <p role="status" className="px-4 py-24 text-center text-muted">
          Checking your account
        </p>
      );
    if (loaded?.userId !== userId)
      return (
        <main className="mx-auto max-w-md px-4 py-24">
          <h1 className="text-xl font-semibold">You are signed in, but your account did not load</h1>
          <p className="mt-2 text-muted">{error} The database may be waking up. Wait a minute and try again.</p>
          <div className="mt-6 flex gap-2">
            <Button onClick={() => void load()}>Try again</Button>
            <Button variant="secondary" onClick={signOut}>
              Sign out
            </Button>
          </div>
        </main>
      );
    const { me, workspaces } = loaded;
    const wanted = chosen ?? localStorage.getItem(CHOSEN);
    const workspace = workspaces.find((w) => w.id === wanted) ?? workspaces[0];
    return (
      <LiveContext value={{ me, workspaces, reload, open }}>
        {workspace ? (
          <InWorkspace key={workspace.id} me={me} workspace={workspace} audio={audio}>
            {children}
          </InWorkspace>
        ) : (
          <FirstWorkspace />
        )}
      </LiveContext>
    );
  };
  return <ToastProvider>{content()}</ToastProvider>;
}

function InWorkspace({ me, workspace, audio, children }: { me: Account; workspace: Workspace; audio: boolean; children: ReactNode }) {
  const { workspaces, open } = useLive()!;
  const store = useMemo(() => {
    const profile: Profile = { id: me.id, full_name: me.full_name, email: me.email, role: workspace.role, other_names: [] };
    return liveStore(profile, workspace);
  }, [me, workspace]);
  const switcher = (
    <div className="space-y-3">
      {workspaces.length > 1 ? (
        <select aria-label="Workspace" className={`${fieldCls} w-full px-2`} value={workspace.id} onChange={(e) => open(e.target.value)}>
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      ) : (
        <p className="truncate font-medium">{workspace.name}</p>
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate">{me.full_name}</p>
          <p className="text-xs text-muted">{ROLE_LABEL[workspace.role]}</p>
        </div>
        <button aria-label="Sign out" title="Sign out" onClick={signOut} className="rounded-md p-2 text-muted hover:text-ink">
          <LogOut size={16} />
        </button>
      </div>
    </div>
  );
  return (
    <Shell store={store} base="" audio={audio} account={switcher} signOut={signOut}>
      {children}
    </Shell>
  );
}

function FirstWorkspace() {
  const { me } = useLive()!;
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Brand />
      <h1 className="mt-8 text-xl font-semibold">Welcome, {me.full_name}</h1>
      {pendingInvitation() ? (
        <>
          <p className="mt-2 text-muted">You opened an invitation before signing in.</p>
          <Link href="/join" className={buttonCls("primary", "mt-6")}>
            Open the invitation
          </Link>
        </>
      ) : (
        <>
          <p className="mt-2 mb-6 text-muted">A workspace holds one team&apos;s meetings and tasks. Nobody outside it can see them. To join a team that already has one, ask for an invitation link.</p>
          <NewWorkspaceForm />
        </>
      )}
      <button className="mt-8 text-muted underline underline-offset-4" onClick={signOut}>
        Sign out
      </button>
    </main>
  );
}

