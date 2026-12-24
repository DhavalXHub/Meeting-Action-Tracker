"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase, supabaseReady } from "@/lib/live-store";
import { Alert, Button, buttonCls, Field, fieldCls } from "./ui";

export function ResetPassword() {
  const [state, setState] = useState<"checking" | "ready" | "expired" | "saved">(supabaseReady ? "checking" : "expired");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseReady) return;
    // Opening the emailed link signs the user in for this one step.
    void supabase()
      .auth.getSession()
      .then(({ data }) => setState(data.session ? "ready" : "expired"));
  }, []);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { error } = await supabase().auth.updateUser({ password: String(new FormData(e.currentTarget).get("password")) });
    if (error) setError(error.message);
    else setState("saved");
  };

  return (
    <main className="mx-auto max-w-sm px-4 py-24">
      <h1 className="text-xl font-semibold">{state === "saved" ? "Your password is changed" : state === "expired" ? "This link no longer works" : "Choose a new password"}</h1>
      {state === "checking" && <p className="mt-2 text-muted">Checking your link</p>}
      {state === "expired" && <p className="mt-2 text-muted">Reset links work once and expire. Ask for a new one from the sign-in page.</p>}
      {state === "ready" && (
        <form onSubmit={save} className="mt-6 space-y-4">
          <Field label="New password" hint="At least 8 characters">
            <input name="password" type="password" required minLength={8} autoComplete="new-password" className={`${fieldCls} w-full`} />
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" className="w-full">
            Save password
          </Button>
        </form>
      )}
      {(state === "saved" || state === "expired") && (
        <Link href="/" className={buttonCls("primary", "mt-6")}>
          {state === "saved" ? "Open the app" : "Go to sign in"}
        </Link>
      )}
    </main>
  );
}
