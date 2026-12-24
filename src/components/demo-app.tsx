"use client";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { demoStore } from "@/lib/demo/demo-store";
import { DEMO_PROFILES } from "@/lib/demo/seed";
import { ROLE_LABEL } from "@/lib/types";
import { Shell } from "./shell";
import { ToastProvider } from "./ui";

const USER = "mat-demo-user";
const never = () => () => {};

export function DemoApp({ children }: { children: ReactNode }) {
  // The demo's data is in this browser, so nothing can be drawn on the server.
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  return <ToastProvider>{inBrowser && <DemoShell>{children}</DemoShell>}</ToastProvider>;
}

function DemoShell({ children }: { children: ReactNode }) {
  const [id, setId] = useState(() => sessionStorage.getItem(USER) ?? DEMO_PROFILES[0].id);
  const me = DEMO_PROFILES.find((p) => p.id === id) ?? DEMO_PROFILES[0];
  const store = useMemo(() => demoStore(me), [me]);
  const banner = (
    <div className="no-print flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line bg-surface px-4 py-2 md:px-8">
      <p>
        <strong className="font-semibold">Demo.</strong> Kept only in this browser.{" "}
        <Link href="/" className="underline underline-offset-4">
          Use the real app
        </Link>
      </p>
      <label className="flex items-center gap-2">
        <span className="text-muted">View as</span>
        <select
          className="min-h-11 rounded-md border border-field bg-surface px-2 md:min-h-8"
          value={me.id}
          onChange={(e) => {
            sessionStorage.setItem(USER, e.target.value);
            setId(e.target.value);
          }}
        >
          {DEMO_PROFILES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name} ({ROLE_LABEL[p.role].toLowerCase()})
            </option>
          ))}
        </select>
      </label>
    </div>
  );
  return (
    <Shell key={me.id} store={store} base="/demo" banner={banner} account={<p className="text-xs text-muted">Signed in as {me.full_name}</p>}>
      {children}
    </Shell>
  );
}
