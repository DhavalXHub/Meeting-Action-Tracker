"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { googleEnabled, supabase, supabaseReady } from "@/lib/live-store";
import { Brand } from "./shell";
import { Alert, Button, buttonCls, Field, fieldCls } from "./ui";

const EXAMPLE = [
  ["Rahul will complete payment integration by Friday.", "Complete payment integration", "Rahul, due Friday"],
  ["The design team should review the UI next week.", "Review the UI", "Needs an owner and a date"],
];

export function Welcome() {
  return (
    <main className="mx-auto grid max-w-5xl gap-12 px-4 py-10 md:grid-cols-[1fr_20rem] md:py-20">
      <div>
        <Brand />
        <h1 className="mt-8 max-w-lg text-2xl leading-tight font-semibold text-balance md:text-[1.75rem]">Turn meeting notes into owned tasks, then see them through to done.</h1>
        <p className="mt-3 max-w-lg text-base text-muted">Paste your notes. Check each task beside the sentence it came from. What is left unfinished comes back in your next agenda.</p>
        <Link href="/demo" className={buttonCls("primary", "mt-6")}>
          Try it with sample data
        </Link>
        <p className="mt-2 text-xs text-muted">No account needed. Nothing leaves your browser.</p>
        <dl className="mt-10 max-w-lg border-t border-line">
          {EXAMPLE.map(([said, task, detail]) => (
            <div key={task} className="grid gap-1 border-b border-line py-4 sm:grid-cols-2 sm:gap-6">
              <dt className="font-serif text-base">
                <span className="bg-marker-soft">{said}</span>
              </dt>
              <dd>
                <p className="font-medium">{task}</p>
                <p className="text-muted">{detail}</p>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {supabaseReady ? <AccountForm /> : <p className="self-start border-t border-ink/70 pt-4 text-muted">Accounts are not set up on this server. The demo works without one.</p>}
    </main>
  );
}

type Mode = "in" | "up" | "forgot";
const COPY: Record<Mode, { title: string; submit: string }> = {
  in: { title: "Sign in", submit: "Sign in" },
  up: { title: "Create an account", submit: "Create account" },
  forgot: { title: "Reset your password", submit: "Send reset link" },
};

/** `returnTo` is where the person lands after confirming an address or signing in with Google. */
export function AccountForm({ start = "in", returnTo = "" }: { start?: Mode; returnTo?: string }) {
  const [mode, setMode] = useState<Mode>(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    void googleEnabled().then(setGoogle);
  }, []);

  const change = (next: Mode) => {
    setMode(next);
    setError(null);
    setSent(null);
  };
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "");
    const email = value("email").trim();
    const { auth } = supabase();
    const origin = window.location.origin;
    setBusy(true);
    setError(null);
    setSent(null);
    if (mode === "in") {
      const { error } = await auth.signInWithPassword({ email, password: value("password") });
      if (error) setError(error.code === "invalid_credentials" ? "That email and password do not match. Try again, or reset your password." : error.message);
    } else if (mode === "up") {
      const { data, error } = await auth.signUp({ email, password: value("password"), options: { data: { full_name: value("name").trim() }, emailRedirectTo: origin + returnTo } });
      if (error) setError(error.message);
      else if (!data.session) setSent(`Open the link we sent to ${email} to finish.`);
    } else {
      const { error } = await auth.resetPasswordForEmail(email, { redirectTo: `${origin}/reset-password` });
      if (error) setError(error.message);
      else setSent(`If ${email} has an account, a reset link is on its way. Free email delivery is slow and limited, so allow a few minutes.`);
    }
    setBusy(false);
  };
  const link = "underline underline-offset-4";

  return (
    <section aria-labelledby="account-title" className="self-start border-t border-ink/70 pt-4">
      <h2 id="account-title" className="text-base font-semibold">
        {COPY[mode].title}
      </h2>
      <form onSubmit={submit} className="mt-4 space-y-4">
        {mode === "up" && (
          <Field label="Full name" hint="As it appears in your meeting notes">
            <input name="name" required maxLength={120} autoComplete="name" className={`${fieldCls} w-full`} />
          </Field>
        )}
        <Field label="Email">
          <input name="email" type="email" required autoComplete="email" className={`${fieldCls} w-full`} />
        </Field>
        {mode !== "forgot" && (
          <Field label="Password" hint={mode === "up" ? "At least 8 characters" : undefined}>
            <input name="password" type="password" required minLength={8} autoComplete={mode === "in" ? "current-password" : "new-password"} className={`${fieldCls} w-full`} />
          </Field>
        )}
        {error && <Alert>{error}</Alert>}
        {sent && <p role="status">{sent}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          {COPY[mode].submit}
        </Button>
      </form>
      <div className="mt-4 flex flex-wrap justify-between gap-3">
        {mode !== "in" && (
          <button className={link} onClick={() => change("in")}>
            Sign in instead
          </button>
        )}
        {mode === "in" && (
          <>
            <button className={link} onClick={() => change("up")}>
              Create an account
            </button>
            <button className={link} onClick={() => change("forgot")}>
              Forgot password?
            </button>
          </>
        )}
      </div>
      {/* Known only after a request, so it comes last: nothing people may be pressing moves when it appears. */}
      {google && mode !== "forgot" && (
        <Button variant="secondary" className="mt-4 w-full" onClick={() => void supabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + returnTo } })}>
          Continue with Google
        </Button>
      )}
      <p className="mt-6 text-xs text-muted">
        For people aged 18 or over.{" "}
        <Link href="/privacy" className={link}>
          How your data is used
        </Link>
      </p>
    </section>
  );
}
