"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { resetDemo } from "@/lib/demo/demo-store";
import { tasksToCsv } from "@/lib/export";
import { account, supabase } from "@/lib/live-store";
import { LIMITS, ROLE_LABEL } from "@/lib/types";
import { useApp } from "./app-context";
import { LinkBox } from "./link-box";
import { useLive } from "./live-app";
import { Button, Dialog, download, Field, fieldCls, PageHeader, SectionTitle, useNotify } from "./ui";
import { NewWorkspaceForm } from "./workspace-forms";

export function SettingsPage() {
  const { isAdmin, href, me } = useApp();
  const live = useLive();
  return (
    <div className="max-w-2xl space-y-10">
      <PageHeader title="Settings" />
      {live ? (
        <>
          <AccountSection />
          <CalendarSection />
          <WorkspaceSection />
        </>
      ) : (
        <section>
          <SectionTitle>Your account</SectionTitle>
          <p className="py-3">
            {me.full_name}, {ROLE_LABEL[me.role].toLowerCase()} in the demo
          </p>
        </section>
      )}
      <DataSection />
      {isAdmin && (
        <Link href={href("/people")} className="block underline underline-offset-4 md:hidden">
          Manage people
        </Link>
      )}
      <Link href="/privacy" className="inline-block underline underline-offset-4">
        How your data is used
      </Link>
      {live && <LeavingSection />}
    </div>
  );
}

/** Runs a change to the account or workspace, loads it again and says how it went. */
function useSave() {
  const notify = useNotify();
  const live = useLive()!;
  const { refresh } = useApp();
  return async (run: () => Promise<unknown>, message: string) => {
    try {
      await run();
      await live.reload();
      await refresh();
      notify.done(message);
      return true;
    } catch (e) {
      notify.failed(e);
      return false;
    }
  };
}

function AccountSection() {
  const { me } = useLive()!;
  const save = useSave();
  const zones = [...new Set([me.time_zone, Intl.DateTimeFormat().resolvedOptions().timeZone, ...Intl.supportedValuesOf("timeZone")])];
  return (
    <section>
      <SectionTitle>Your account</SectionTitle>
      <form
        className="space-y-4 pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void save(() => account.update({ full_name: String(form.get("name")).trim(), time_zone: String(form.get("zone")) }), "Account saved");
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" hint="Notes are matched to this name">
            <input name="name" required pattern=".*\S.*" maxLength={LIMITS.name} autoComplete="name" defaultValue={me.full_name} className={`${fieldCls} w-full`} />
          </Field>
          <Field label="Time zone" hint="Reminders arrive in your morning">
            <select name="zone" defaultValue={me.time_zone} className={`${fieldCls} w-full`}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="text-muted">Signed in as {me.email}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Save</Button>
          <Button variant="secondary" onClick={() => void supabase().auth.signOut({ scope: "local" })}>
            Sign out
          </Button>
          <Button variant="secondary" onClick={() => void supabase().auth.signOut({ scope: "global" })}>
            Sign out on every device
          </Button>
        </div>
      </form>
    </section>
  );
}

function CalendarSection() {
  const notify = useNotify();
  const [on, setOn] = useState<boolean | null>(null);
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => void account.calendarOn().then(setOn, notify.failed), [notify]);
  const run = (change: () => Promise<void>) => void change().catch(notify.failed);
  const create = () =>
    run(async () => {
      setLink(`${window.location.origin}/api/calendar/${await account.createCalendar()}.ics`);
      setOn(true);
    });
  return (
    <section>
      <SectionTitle>Deadlines in your calendar</SectionTitle>
      <p className="py-3 text-muted">A private address that Google Calendar, Outlook or Apple Calendar can follow. It shows the open tasks you own, in every workspace. Add it with “From URL” or “Subscribe”.</p>
      {link && <LinkBox link={link} note="Anyone with this address can see your deadlines." email={{ subject: "My deadlines", body: "Calendar address:" }} />}
      <div className="mt-3 flex gap-2">
        {on === false && (
          <Button variant="secondary" onClick={create}>
            Create the address
          </Button>
        )}
        {on && !link && (
          <Button variant="secondary" onClick={create}>
            Replace the address
          </Button>
        )}
        {on && (
          <Button
            variant="secondary"
            onClick={() =>
              run(async () => {
                await account.removeCalendar();
                setLink(null);
                setOn(false);
              })
            }
          >
            Turn it off
          </Button>
        )}
      </div>
    </section>
  );
}

function WorkspaceSection() {
  const { workspace, isAdmin } = useApp();
  const save = useSave();
  const [creating, setCreating] = useState(false);
  return (
    <section>
      <SectionTitle>Workspace</SectionTitle>
      {isAdmin ? (
        <form
          key={workspace.id}
          className="space-y-4 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void save(() => account.updateWorkspace(workspace.id, { name: String(form.get("name")).trim(), day_first: form.get("order") === "day" }), "Workspace saved");
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <input name="name" required pattern=".*\S.*" maxLength={LIMITS.workspaceName} defaultValue={workspace.name} className={`${fieldCls} w-full`} />
            </Field>
            <Field label="Dates in notes" hint="How “5/1” is read">
              <select name="order" defaultValue={workspace.day_first ? "day" : "month"} className={`${fieldCls} w-full`}>
                <option value="day">Day first: 5 January</option>
                <option value="month">Month first: 1 May</option>
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Save</Button>
            <Button variant="secondary" onClick={() => setCreating(true)}>
              New workspace
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-3 pt-3">
          <p>
            {workspace.name}, {ROLE_LABEL[workspace.role].toLowerCase()}
          </p>
          <Button variant="secondary" onClick={() => setCreating(true)}>
            New workspace
          </Button>
        </div>
      )}
      {creating && (
        <Dialog title="New workspace" onClose={() => setCreating(false)}>
          <NewWorkspaceForm />
        </Dialog>
      )}
    </section>
  );
}

function DataSection() {
  const { isAdmin, store, workspace, tasks, meetings, items, profiles, ownerOf, meetingOf, refresh } = useApp();
  const notify = useNotify();
  const [progress, setProgress] = useState<string | null>(null);
  const exportAll = async () => {
    try {
      const details = [];
      for (const [i, m] of meetings.entries()) {
        setProgress(`Collecting meeting ${i + 1} of ${meetings.length}`);
        const { notes, people } = await store.meetingDetail(m.id);
        details.push({ ...m, original_notes: notes, people, items: items.filter((x) => x.meeting_id === m.id) });
      }
      const all = [];
      for (const [i, t] of tasks.entries()) {
        setProgress(`Collecting task ${i + 1} of ${tasks.length}`);
        all.push({ ...t, ...(await store.taskDetail(t.id)) });
      }
      download("meeting-action-tracker.json", "application/json", JSON.stringify({ exported_at: new Date().toISOString(), workspace, people: profiles, meetings: details, tasks: all }, null, 2));
    } catch (e) {
      notify.failed(e);
    }
    setProgress(null);
  };
  return (
    <section>
      <SectionTitle>Your data</SectionTitle>
      <p className="py-3 text-muted">{isAdmin ? "The full copy includes meeting notes, comments and history. Keep it somewhere safe." : "Downloads include the meetings and tasks you can see."}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => download("tasks.csv", "text/csv", tasksToCsv(tasks, ownerOf, meetingOf))}>
          Download tasks (CSV)
        </Button>
        <Button variant="secondary" disabled={progress !== null} onClick={() => void exportAll()}>
          {progress ?? "Download everything (JSON)"}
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
  );
}

type Leaving = "leave" | "workspace" | "account";
function LeavingSection() {
  const { workspace, store, me, profiles } = useApp();
  const live = useLive()!;
  const notify = useNotify();
  const [asking, setAsking] = useState<Leaving | null>(null);
  const [busy, setBusy] = useState(false);
  const onlyOwner = me.role === "owner" && profiles.filter((p) => p.role === "owner").length === 1;
  const TEXT: Record<Leaving, { title: string; body: string; button: string; type?: string; run: () => Promise<void> }> = {
    leave: { title: `Leave ${workspace.name}?`, body: "You lose access at once. Your open tasks become unassigned. You need a new invitation to come back.", button: "Leave", run: () => store.removePerson(me.id, null) },
    workspace: { title: `Delete ${workspace.name}?`, body: "Every meeting, note, task and comment in it is deleted for everyone. This cannot be undone. Download a copy first if you may need it.", button: "Delete workspace", type: workspace.name, run: () => account.deleteWorkspace(workspace.id, workspace.name) },
    account: { title: "Delete your account?", body: "Your account is deleted, with every workspace where you are the only person. In other workspaces your open tasks become unassigned and your name stays on finished work. This cannot be undone.", button: "Delete account", type: "delete", run: () => account.remove() },
  };
  const ask = asking && TEXT[asking];
  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await ask!.run();
      if (asking === "account") await supabase().auth.signOut({ scope: "local" });
      else await live.reload();
    } catch (error) {
      notify.failed(error);
      setBusy(false);
    }
  };
  return (
    <section>
      <SectionTitle>Leaving</SectionTitle>
      <div className="flex flex-wrap gap-2 pt-4">
        {!onlyOwner && (
          <Button variant="secondary" onClick={() => setAsking("leave")}>
            Leave this workspace
          </Button>
        )}
        {me.role === "owner" && (
          <Button variant="secondary" className="text-danger" onClick={() => setAsking("workspace")}>
            Delete this workspace
          </Button>
        )}
        <Button variant="secondary" className="text-danger" onClick={() => setAsking("account")}>
          Delete your account
        </Button>
      </div>
      {onlyOwner && <p className="mt-3 text-muted">You are the only owner. To leave, make someone else an owner first.</p>}
      {ask && (
        <Dialog title={ask.title} onClose={() => setAsking(null)}>
          <form onSubmit={(e) => void confirm(e)} className="space-y-4">
            <p>{ask.body}</p>
            {ask.type && (
              <Field label={`Type ${ask.type} to confirm`}>
                <input required pattern={ask.type.replace(/[.*+?^${}()|[\]\\/&~!#%,:;<=>@`"'-]/g, "\\$&")} autoComplete="off" className={`${fieldCls} w-full`} />
              </Field>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" disabled={busy}>
                {ask.button}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
