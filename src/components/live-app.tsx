"use client";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { liveStore, supabase, supabaseReady } from "@/lib/live-store";
import type { Profile } from "@/lib/types";
import { Shell } from "./shell";
import { Welcome } from "./welcome";
import { Button, ToastProvider } from "./ui";

type Account = { state: "checking" } | { state: "signed-out" } | { state: "failed" } | { state: "ready"; me: Profile };

export function LiveApp({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null | undefined>(supabaseReady ? undefined : null);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ userId: string; me: Profile | null } | null>(null);

  useEffect(() => {
    if (!supabaseReady) return;
    const { data } = supabase().auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") router.push("/reset-password");
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, [router]);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    void supabase()
      .from("profiles")
      .select("id, full_name, email, role")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => current && setLoaded({ userId, me: data as Profile | null }));
    return () => {
      current = false;
    };
  }, [userId, attempt]);

  const account: Account =
    userId === undefined ? { state: "checking" }
    : userId === null ? { state: "signed-out" }
    : loaded?.userId !== userId ? { state: "checking" }
    : loaded.me ? { state: "ready", me: loaded.me }
    : { state: "failed" };

  return (
    <ToastProvider>
      {account.state === "checking" && (
        <p role="status" className="px-4 py-24 text-center text-muted">
          Checking your account
        </p>
      )}
      {account.state === "signed-out" && <Welcome />}
      {account.state === "failed" && (
        <main className="mx-auto max-w-md px-4 py-24">
          <h1 className="text-xl font-semibold">You are signed in, but your profile did not load</h1>
          <p className="mt-2 text-muted">The database may be waking up. Wait a few seconds and try again. If this keeps happening, ask an admin to check your account.</p>
          <div className="mt-6 flex gap-2">
            <Button
              onClick={() => {
                setLoaded(null);
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </Button>
            <Button variant="secondary" onClick={() => void supabase().auth.signOut({ scope: "local" })}>
              Sign out
            </Button>
          </div>
        </main>
      )}
      {account.state === "ready" && <SignedIn me={account.me}>{children}</SignedIn>}
    </ToastProvider>
  );
}

function SignedIn({ me, children }: { me: Profile; children: ReactNode }) {
  const store = useMemo(() => liveStore(me), [me]);
  const account = (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="truncate font-medium">{me.full_name}</p>
        <p className="text-xs text-muted">{me.role === "admin" ? "Admin" : "Member"}</p>
      </div>
      <button aria-label="Sign out" title="Sign out" onClick={() => void supabase().auth.signOut({ scope: "local" })} className="rounded-md p-2 text-muted hover:text-ink">
        <LogOut size={16} />
      </button>
    </div>
  );
  return (
    <Shell store={store} base="" account={account}>
      {children}
    </Shell>
  );
}
