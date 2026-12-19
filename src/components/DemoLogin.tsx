"use client";
import { ClipboardList, ShieldCheck, User } from "lucide-react";
import { DEMO_PROFILES } from "@/lib/client-store";
import { LOCAL_DEMO } from "@/lib/mode";
import type { Profile } from "@/lib/types";

/** Account picker for demo mode. There is no password: this is NOT authentication. */
export function DemoLogin({ onPick }: { onPick: (p: Profile) => void }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2">
          <div className="rounded-md bg-indigo-600 p-1.5 text-white">
            <ClipboardList size={18} />
          </div>
          <span className="text-lg font-semibold text-zinc-900">Meeting Action Tracker</span>
        </div>
        <div className="space-y-4 rounded-lg border border-zinc-200 bg-white p-6">
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Choose a demo account</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {LOCAL_DEMO ? "Local demo mode (development only)." : "Supabase is not configured."} No password or email is needed.
            </p>
          </div>
          <ul className="space-y-2">
            {DEMO_PROFILES.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => onPick(p)}
                  className="flex w-full items-center gap-3 rounded-md border border-zinc-200 px-3 py-2.5 text-left hover:border-indigo-300 hover:bg-indigo-50/40"
                >
                  <span className="rounded-full bg-zinc-100 p-2 text-zinc-600">{p.role === "admin" ? <ShieldCheck size={16} /> : <User size={16} />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-zinc-900">{p.full_name}</span>
                    <span className="block text-xs text-zinc-500">{p.role === "admin" ? "Admin: create meetings, assign and edit all tasks" : "Employee: sees and updates only their own tasks"}</span>
                  </span>
                  <span className="text-xs font-medium capitalize text-indigo-600">{p.role}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <strong>Demo only:</strong> this is not real authentication. Roles are cosmetic and data is stored in this browser. Production uses Supabase Auth, JWT verification and Row Level Security.
          </p>
        </div>
      </div>
    </div>
  );
}
