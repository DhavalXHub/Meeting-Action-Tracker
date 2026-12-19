"use client";
import { useState } from "react";
import { ClipboardList, Loader2 } from "lucide-react";
import { supabase } from "@/lib/client-store";
import { Button, Field, inputCls } from "./ui";

export function AuthScreen() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const client = supabase();
    const { data, error } =
      mode === "in"
        ? await client.auth.signInWithPassword({ email, password })
        : await client.auth.signUp({
            email,
            password,
            // Confirmation link returns to whichever origin the user signed up on (localhost or production).
            options: { data: { full_name: name.trim().slice(0, 120) }, emailRedirectTo: window.location.origin },
          });
    setBusy(false);
    if (error) return setMsg({ kind: "error", text: error.message });
    if (mode === "up" && !data.session) setMsg({ kind: "info", text: "Check your email to confirm your account, then sign in." });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <div className="rounded-md bg-indigo-600 p-1.5 text-white">
            <ClipboardList size={18} />
          </div>
          <span className="text-lg font-semibold text-zinc-900">Meeting Action Tracker</span>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-lg border border-zinc-200 bg-white p-6">
          <h1 className="text-base font-semibold text-zinc-900">{mode === "in" ? "Sign in" : "Create account"}</h1>
          {mode === "up" && (
            <Field label="Full name">
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="name" />
            </Field>
          )}
          <Field label="Email">
            <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </Field>
          <Field label="Password" hint={mode === "up" ? "At least 8 characters." : undefined}>
            <input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === "in" ? "current-password" : "new-password"} />
          </Field>
          {msg && <p className={msg.kind === "error" ? "text-sm text-red-700" : "text-sm text-zinc-700"}>{msg.text}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} {mode === "in" ? "Sign in" : "Create account"}
          </Button>
          <p className="text-center text-xs text-zinc-500">
            {mode === "in" ? "New here? " : "Already have an account? "}
            <button type="button" className="font-medium text-indigo-600 hover:underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
              {mode === "in" ? "Create an account" : "Sign in"}
            </button>
          </p>
          <p className="text-center text-[11px] text-zinc-400">New accounts are employees. Admin access is granted by an existing admin.</p>
        </form>
      </div>
    </div>
  );
}
