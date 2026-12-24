"use client";
import Link from "next/link";
import { tasksToCsv } from "@/lib/export";
import { resetDemo } from "@/lib/demo/demo-store";
import { supabase } from "@/lib/live-store";
import { useApp } from "./app-context";
import { Button, download, PageHeader, SectionTitle, useNotify } from "./ui";

export function SettingsPage() {
  const { me, isAdmin, store, tasks, meetings, profiles, ownerOf, meetingOf, refresh, href } = useApp();
  const notify = useNotify();
  const exportAll = async () => {
    try {
      const withNotes = isAdmin ? await Promise.all(meetings.map(async (m) => ({ ...m, original_notes: await store.getNotes(m.id) }))) : meetings;
      download("meeting-action-tracker.json", "application/json", JSON.stringify({ exported_at: new Date().toISOString(), people: profiles, meetings: withNotes, tasks }, null, 2));
    } catch (e) {
      notify.failed(e);
    }
  };
  return (
    <div className="max-w-2xl space-y-10">
      <PageHeader title="Settings" />
      <section>
        <SectionTitle>Your account</SectionTitle>
        <dl className="divide-y divide-line">
          {[
            ["Name", me.full_name],
            ["Email", me.email],
            ["Role", isAdmin ? "Admin" : "Member"],
          ].map(([k, v]) => (
            <div key={k} className="grid grid-cols-[6rem_1fr] py-3">
              <dt className="text-muted">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {store.mode === "live" && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void supabase().auth.signOut({ scope: "local" })}>
              Sign out
            </Button>
            <Button variant="secondary" onClick={() => void supabase().auth.signOut({ scope: "global" })}>
              Sign out on every device
            </Button>
          </div>
        )}
      </section>
      <section>
        <SectionTitle>Your data</SectionTitle>
        <p className="py-3 text-muted">{isAdmin ? "The full copy includes meeting notes. Keep it somewhere safe." : "Downloads include the tasks assigned to you."}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => download("tasks.csv", "text/csv", tasksToCsv(tasks, ownerOf, meetingOf))}>
            Download tasks (CSV)
          </Button>
          <Button variant="secondary" onClick={exportAll}>
            Download everything (JSON)
          </Button>
          {store.mode === "demo" && (
            <Button
              variant="secondary"
              onClick={() => {
                resetDemo();
                void refresh().then(() => notify.done("The sample data is back to the start"));
              }}
            >
              Reset the demo
            </Button>
          )}
        </div>
      </section>
      {isAdmin && (
        <Link href={href("/people")} className="block underline underline-offset-4 md:hidden">
          Manage people
        </Link>
      )}
      <Link href="/privacy" className="inline-block underline underline-offset-4">
        How your data is used
      </Link>
    </div>
  );
}
