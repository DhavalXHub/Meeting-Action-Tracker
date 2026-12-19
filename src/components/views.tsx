"use client";
import { useMemo, useState } from "react";
import { AlertCircle, CalendarClock, CalendarDays, CheckCircle2, CircleDashed, ListChecks, Loader2, Pencil, Plus, Search, Timer, Trash2, Inbox, ChevronDown } from "lucide-react";
import { resetDemo, type Store } from "@/lib/client-store";
import { PRIORITIES, STATUSES, STATUS_LABEL, type Priority, type Status, type Task } from "@/lib/types";
import type { Data, View } from "./App";
import { Button, Card, Empty, Field, Modal, PriorityBadge, StatusBadge, cx, fmtDate, inputCls, todayIso, useToast } from "./ui";

type Props = { store: Store; data: Data; refresh: () => Promise<void>; go: (v: View) => void };

const isOverdue = (t: Task) => !!t.deadline && t.status !== "completed" && t.deadline < todayIso();

function ownerLabel(t: Task, data: Data) {
  if (t.owner_id) return data.profiles.find((p) => p.id === t.owner_id)?.full_name ?? "Assigned user";
  return t.owner_name ? `${t.owner_name} (unregistered)` : "Unassigned";
}

function useStatusChange(store: Store, refresh: () => Promise<void>) {
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);
  const change = async (t: Task, status: Status) => {
    setPending(t.id);
    try {
      await store.updateTask(t.id, { status });
      await refresh();
      toast("success", `Marked “${t.title}” as ${STATUS_LABEL[status].toLowerCase()}`);
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Update failed");
    } finally {
      setPending(null);
    }
  };
  return { change, pending };
}

function StatusSelect({ t, onChange, busy }: { t: Task; onChange: (s: Status) => void; busy: boolean }) {
  return (
    <select
      aria-label={`Status of ${t.title}`}
      disabled={busy}
      className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs"
      value={t.status}
      onChange={(e) => onChange(e.target.value as Status)}
    >
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {STATUS_LABEL[s]}
        </option>
      ))}
    </select>
  );
}

export function Overview({ store, data, go }: Props) {
  const isAdmin = store.me.role === "admin";
  const tasks = isAdmin ? data.tasks : data.tasks.filter((t) => t.owner_id === store.me.id);
  const count = (s: Status) => tasks.filter((t) => t.status === s).length;
  const stats = [
    { label: "Total tasks", value: tasks.length, icon: ListChecks, cls: "text-zinc-700" },
    { label: "Pending", value: count("pending"), icon: CircleDashed, cls: "text-amber-600" },
    { label: "In progress", value: count("in_progress"), icon: Timer, cls: "text-blue-600" },
    { label: "Completed", value: count("completed"), icon: CheckCircle2, cls: "text-emerald-600" },
    { label: "Overdue", value: tasks.filter(isOverdue).length, icon: AlertCircle, cls: "text-red-600" },
  ];
  const done = tasks.length ? Math.round((count("completed") / tasks.length) * 100) : 0;
  const upcoming = tasks
    .filter((t) => t.deadline && t.status !== "completed")
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!))
    .slice(0, 6);
  const recent = data.meetings.slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">Overview</h1>
          <p className="mt-1 text-sm text-zinc-500">{isAdmin ? "Follow-through across all meetings." : "Your assigned work at a glance."}</p>
        </div>
        {isAdmin && (
          <Button onClick={() => go("new")}>
            <Plus size={16} /> Create meeting / Extract action items
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500">{s.label}</span>
              <s.icon size={16} className={s.cls} />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900">{s.value}</p>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-700">Completion</span>
          <span className="tabular-nums text-zinc-500">{done}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-zinc-100">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${done}%` }} />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-3">
            <CalendarClock size={16} className="text-zinc-500" />
            <h2 className="text-sm font-semibold text-zinc-900">Upcoming deadlines</h2>
          </div>
          {upcoming.length === 0 ? (
            <Empty icon={<CalendarClock size={18} />} title="No upcoming deadlines" />
          ) : (
            <ul className="divide-y divide-zinc-100">
              {upcoming.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-zinc-900">{t.title}</p>
                    <p className="text-xs text-zinc-500">{ownerLabel(t, data)}</p>
                  </div>
                  <span className={cx("shrink-0 text-xs tabular-nums", isOverdue(t) ? "font-medium text-red-600" : "text-zinc-600")}>
                    {isOverdue(t) ? "Overdue · " : ""}
                    {fmtDate(t.deadline)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-3">
            <CalendarDays size={16} className="text-zinc-500" />
            <h2 className="text-sm font-semibold text-zinc-900">Recent meetings</h2>
          </div>
          {recent.length === 0 ? (
            <Empty
              icon={<Inbox size={18} />}
              title="No meetings yet"
              body={isAdmin ? "Paste your first meeting notes to turn decisions into tracked tasks." : "Meetings with tasks assigned to you will appear here."}
              action={isAdmin && <Button onClick={() => go("new")}>New meeting</Button>}
            />
          ) : (
            <ul className="divide-y divide-zinc-100">
              {recent.map((m) => {
                const mt = data.tasks.filter((t) => t.meeting_id === m.id);
                return (
                  <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-zinc-900">{m.title}</p>
                      <p className="text-xs text-zinc-500">{fmtDate(m.meeting_date)}</p>
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-zinc-600">
                      {mt.filter((t) => t.status === "completed").length}/{mt.length} done
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

export function MeetingsView({ store, data, refresh, go }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const { change, pending } = useStatusChange(store, refresh);
  const isAdmin = store.me.role === "admin";
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">Meetings</h1>
          <p className="mt-1 text-sm text-zinc-500">{data.meetings.length} meeting{data.meetings.length === 1 ? "" : "s"}</p>
        </div>
        {isAdmin && (
          <Button onClick={() => go("new")}>
            <Plus size={16} /> New meeting
          </Button>
        )}
      </div>
      {data.meetings.length === 0 ? (
        <Card>
          <Empty icon={<CalendarDays size={18} />} title="No meetings yet" />
        </Card>
      ) : (
        <div className="space-y-2">
          {data.meetings.map((m) => {
            const mt = data.tasks.filter((t) => t.meeting_id === m.id);
            const done = mt.filter((t) => t.status === "completed").length;
            const isOpen = open === m.id;
            return (
              <Card key={m.id}>
                <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => setOpen(isOpen ? null : m.id)} aria-expanded={isOpen}>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-900">{m.title}</p>
                    <p className="text-xs text-zinc-500">
                      {fmtDate(m.meeting_date)} · {mt.length} task{mt.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-zinc-100 sm:block">
                      <div className="h-full bg-emerald-500" style={{ width: `${mt.length ? (done / mt.length) * 100 : 0}%` }} />
                    </div>
                    <span className="text-xs tabular-nums text-zinc-600">
                      {done}/{mt.length}
                    </span>
                    <ChevronDown size={16} className={cx("text-zinc-400 transition-transform", isOpen && "rotate-180")} />
                  </div>
                </button>
                {isOpen && (
                  <div className="space-y-3 border-t border-zinc-100 px-4 py-3">
                    <ul className="divide-y divide-zinc-100">
                      {mt.map((t) => (
                        <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <div className="min-w-0">
                            <p className="text-sm text-zinc-900">{t.title}</p>
                            <p className="text-xs text-zinc-500">
                              {ownerLabel(t, data)} · Due {fmtDate(t.deadline)}
                            </p>
                          </div>
                          {isAdmin || t.owner_id === store.me.id ? (
                            <StatusSelect t={t} busy={pending === t.id} onChange={(s) => change(t, s)} />
                          ) : (
                            <StatusBadge status={t.status} />
                          )}
                        </li>
                      ))}
                    </ul>
                    {isAdmin && m.original_notes && (
                      <details className="text-xs">
                        <summary className="cursor-pointer text-zinc-500">Original notes</summary>
                        <pre className="mt-2 whitespace-pre-wrap rounded-md bg-zinc-50 p-3 font-mono text-zinc-700">{m.original_notes}</pre>
                      </details>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TasksView({ store, data, refresh }: Props) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [owner, setOwner] = useState("");
  const [prio, setPrio] = useState<Priority | "">("");
  const [editing, setEditing] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const { change, pending } = useStatusChange(store, refresh);
  const meetingName = (id: string) => data.meetings.find((m) => m.id === id)?.title ?? "—";

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.tasks.filter(
      (t) =>
        (!needle || t.title.toLowerCase().includes(needle) || t.description.toLowerCase().includes(needle)) &&
        (!status || t.status === status) &&
        (!prio || t.priority === prio) &&
        (!owner || (owner === "__none" ? !t.owner_id : t.owner_id === owner)),
    );
  }, [data.tasks, q, status, prio, owner]);

  const del = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await store.deleteTask(deleting.id);
      await refresh();
      toast("success", "Task deleted");
      setDeleting(null);
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">Tasks</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {rows.length} of {data.tasks.length} tasks
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input className={cx(inputCls, "pl-8")} placeholder="Search tasks…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tasks" />
        </div>
        <select aria-label="Filter by status" className={cx(inputCls, "w-auto")} value={status} onChange={(e) => setStatus(e.target.value as Status | "")}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select aria-label="Filter by owner" className={cx(inputCls, "w-auto")} value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">All owners</option>
          <option value="__none">Unassigned</option>
          {data.profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name}
            </option>
          ))}
        </select>
        <select aria-label="Filter by priority" className={cx(inputCls, "w-auto")} value={prio} onChange={(e) => setPrio(e.target.value as Priority | "")}>
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p[0].toUpperCase() + p.slice(1)}
            </option>
          ))}
        </select>
      </div>
      <Card className="overflow-x-auto">
        {rows.length === 0 ? (
          <Empty icon={<ListChecks size={18} />} title={data.tasks.length ? "No tasks match these filters" : "No tasks yet"} />
        ) : (
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Task</th>
                <th className="px-4 py-2 font-medium">Owner</th>
                <th className="px-4 py-2 font-medium">Deadline</th>
                <th className="px-4 py-2 font-medium">Priority</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-zinc-50/60">
                  <td className="max-w-xs px-4 py-2.5">
                    <p className="truncate font-medium text-zinc-900">{t.title}</p>
                    <p className="truncate text-xs text-zinc-500">
                      {meetingName(t.meeting_id)} · Created {fmtDate(t.created_at)}
                    </p>
                  </td>
                  <td className={cx("px-4 py-2.5", !t.owner_id && "text-amber-700")}>{ownerLabel(t, data)}</td>
                  <td className={cx("px-4 py-2.5 tabular-nums", isOverdue(t) ? "font-medium text-red-600" : "text-zinc-700")}>{fmtDate(t.deadline)}</td>
                  <td className="px-4 py-2.5">
                    <PriorityBadge priority={t.priority} />
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusSelect t={t} busy={pending === t.id} onChange={(s) => change(t, s)} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button aria-label={`Edit ${t.title}`} className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100" onClick={() => setEditing(t)}>
                      <Pencil size={14} />
                    </button>
                    <button aria-label={`Delete ${t.title}`} className="rounded p-1.5 text-zinc-500 hover:bg-red-50 hover:text-red-600" onClick={() => setDeleting(t)}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {editing && <EditTask task={editing} store={store} data={data} refresh={refresh} onClose={() => setEditing(null)} />}
      {deleting && (
        <Modal title="Delete task?" onClose={() => setDeleting(null)}>
          <p className="text-sm text-zinc-600">
            “{deleting.title}” will be permanently deleted. This can&apos;t be undone.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={del} disabled={busy}>
              {busy && <Loader2 size={16} className="animate-spin" />} Delete
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function EditTask({ task, store, data, refresh, onClose }: { task: Task; store: Store; data: Data; refresh: () => Promise<void>; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ ...task });
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return toast("error", "Title is required");
    setBusy(true);
    try {
      await store.updateTask(task.id, {
        title: f.title.trim(),
        description: f.description.trim(),
        owner_id: f.owner_id,
        owner_name: f.owner_id ? null : f.owner_name,
        deadline: f.deadline || null,
        priority: f.priority,
        status: f.status,
      });
      await refresh();
      toast("success", "Task updated");
      onClose();
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Edit task" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Title">
          <input className={inputCls} value={f.title} maxLength={300} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        </Field>
        <Field label="Description">
          <textarea className={cx(inputCls, "min-h-20")} value={f.description} maxLength={2000} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Owner">
            <select className={inputCls} value={f.owner_id ?? ""} onChange={(e) => setF({ ...f, owner_id: e.target.value || null })}>
              <option value="">{f.owner_name ? `Unassigned (“${f.owner_name}”)` : "Unassigned"}</option>
              {data.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Deadline">
            <input type="date" className={inputCls} value={f.deadline ?? ""} onChange={(e) => setF({ ...f, deadline: e.target.value || null })} />
          </Field>
          <Field label="Priority">
            <select className={inputCls} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p[0].toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select className={inputCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Status })}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {task.source_context && <p className="rounded-md bg-zinc-50 p-2 text-xs italic text-zinc-500">Source: “{task.source_context}”</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} Save changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function MyTasksView({ store, data, refresh }: Props) {
  const { change, pending } = useStatusChange(store, refresh);
  const [open, setOpen] = useState<string | null>(null);
  const mine = data.tasks
    .filter((t) => t.owner_id === store.me.id)
    .sort((a, b) => Number(a.status === "completed") - Number(b.status === "completed") || (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
  const meeting = (id: string) => data.meetings.find((m) => m.id === id);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">My tasks</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {mine.filter((t) => t.status !== "completed").length} open · {mine.filter((t) => t.status === "completed").length} completed
        </p>
      </div>
      {mine.length === 0 ? (
        <Card>
          <Empty icon={<CheckCircle2 size={18} />} title="Nothing assigned to you" body="Tasks assigned to you from meetings will show up here." />
        </Card>
      ) : (
        <div className="space-y-2">
          {mine.map((t) => (
            <Card key={t.id} className={cx("p-4", t.status === "completed" && "opacity-70")}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === t.id ? null : t.id)} aria-expanded={open === t.id}>
                  <p className={cx("text-sm font-medium text-zinc-900", t.status === "completed" && "line-through")}>{t.title}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <span className={cx(isOverdue(t) && "font-medium text-red-600")}>
                      {isOverdue(t) ? "Overdue · " : "Due "}
                      {fmtDate(t.deadline)}
                    </span>
                    <PriorityBadge priority={t.priority} />
                    <span>{meeting(t.meeting_id)?.title}</span>
                  </p>
                </button>
                <div className="flex items-center gap-2">
                  <StatusSelect t={t} busy={pending === t.id} onChange={(s) => change(t, s)} />
                  {t.status !== "completed" && (
                    <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={pending === t.id} onClick={() => change(t, "completed")}>
                      <CheckCircle2 size={14} /> Complete
                    </Button>
                  )}
                </div>
              </div>
              {open === t.id && (
                <div className="mt-3 space-y-1 border-t border-zinc-100 pt-3 text-sm text-zinc-600">
                  {t.description && <p>{t.description}</p>}
                  {t.source_context && <p className="text-xs italic text-zinc-500">From the meeting: “{t.source_context}”</p>}
                  <p className="text-xs text-zinc-400">Meeting date {fmtDate(meeting(t.meeting_id)?.meeting_date ?? null)} · Updated {fmtDate(t.updated_at)}</p>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function SettingsView({ store, refresh }: Props) {
  const toast = useToast();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-zinc-900">Settings</h1>
      <Card className="divide-y divide-zinc-100">
        {[
          ["Name", store.me.full_name],
          ["Email", store.me.email],
          ["Role", store.me.role === "admin" ? "Admin" : "Employee"],
          ["Mode", store.mode === "demo" ? "Demo (browser storage, no real auth)" : "Production (Supabase Auth + RLS)"],
        ].map(([k, v]) => (
          <div key={k} className="flex items-center justify-between px-4 py-3 text-sm">
            <span className="text-zinc-500">{k}</span>
            <span className="font-medium text-zinc-900">{v}</span>
          </div>
        ))}
      </Card>
      <p className="text-xs text-zinc-500">Roles can only be changed by an admin through the database. New accounts are always employees.</p>
      {store.mode === "demo" && (
        <Button
          variant="secondary"
          onClick={async () => {
            resetDemo();
            await refresh();
            toast("success", "Demo data cleared");
          }}
        >
          Reset demo data
        </Button>
      )}
    </div>
  );
}
