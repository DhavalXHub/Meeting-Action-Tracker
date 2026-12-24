"use client";
import { useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Loader2, Sparkles, Trash2, Upload, Plus, CheckCheck, Quote } from "lucide-react";
import type { Store } from "@/lib/client-store";
import { LIMITS, PRIORITIES, type ExtractedTask, type Priority, type Profile } from "@/lib/types";
import { matchProfile } from "@/lib/people";
import type { Data, View } from "./App";
import { Button, Card, Field, inputCls, todayIso, useToast, cx } from "./ui";

type Draft = {
  key: string;
  title: string;
  description: string;
  owner_id: string | null;
  owner_name: string | null;
  deadline: string | null;
  deadline_text: string | null;
  priority: Priority;
  source_context: string;
  is_group: boolean;
  check_deadline: boolean;
  /** The source sentence is not in the notes, so a person must confirm the task first. */
  needs_confirmation: boolean;
};

function toDraft(t: ExtractedTask, profiles: Profile[]): Draft {
  const person = matchProfile(t.owner_name, profiles);
  return {
    key: crypto.randomUUID(),
    title: t.title,
    description: t.description,
    owner_id: person?.id ?? null,
    owner_name: person ? null : (t.owner_name ?? t.owner_group),
    is_group: !t.owner_name && !!t.owner_group,
    deadline: t.deadline,
    deadline_text: t.deadline_text,
    priority: t.priority,
    source_context: t.source_context,
    check_deadline: t.flags.includes("check_deadline"),
    needs_confirmation: t.flags.includes("source_not_found"),
  };
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-amber-800 ring-1 ring-amber-200">
      <AlertTriangle size={12} /> {children}
    </span>
  );
}

const SAMPLE = `Sprint planning — checkout revamp
Rahul will complete payment integration by Friday.
Priya will prepare the project presentation.
The design team should review the UI next week.
We discussed the upcoming product launch.
Action: Alex to update the API docs by tomorrow (urgent).`;

export function NewMeeting({ store, data, refresh, go }: { store: Store; data: Data; refresh: () => Promise<void>; go: (v: View) => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayIso());
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<"extract" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [possible, setPossible] = useState<ExtractedTask[]>([]);
  const [meta, setMeta] = useState<{ engine: string; warning?: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const assignable = data.profiles;

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(txt|md|markdown)$/i.test(f.name) && !f.type.startsWith("text/")) return toast("error", "Only .txt or .md files are supported");
    if (f.size > LIMITS.uploadBytes) return toast("error", "File is too large (max 1 MB)");
    const text = await f.text();
    setNotes(text.slice(0, LIMITS.notes));
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
    toast("success", `Loaded ${f.name}`);
  };

  const extract = async () => {
    setError(null);
    if (!notes.trim()) return setError("Paste or upload meeting notes first.");
    setBusy("extract");
    try {
      const res = await store.extract(notes, date);
      setMeta({ engine: res.engine, warning: res.warning });
      setDrafts(res.tasks.map((t) => toDraft(t, assignable)));
      setPossible(res.possible);
      if (res.tasks.length === 0) toast("success", "No action items found in these notes");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Extraction failed");
    } finally {
      setBusy(null);
    }
  };

  const update = (key: string, patch: Partial<Draft>) => setDrafts((d) => d!.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const approve = async () => {
    if (!drafts?.length) return;
    if (!title.trim()) return setError("Add a meeting title before saving.");
    if (drafts.some((d) => !d.title.trim())) return setError("Every task needs a title.");
    if (drafts.some((d) => d.needs_confirmation)) return setError("Confirm or remove the tasks whose source is not in the notes.");
    setError(null);
    setBusy("save");
    try {
      await store.createMeeting({
        title: title.trim(),
        meeting_date: date,
        original_notes: notes,
        tasks: drafts.map((d) => ({
          title: d.title.trim(),
          description: d.description.trim(),
          owner_id: d.owner_id,
          owner_name: d.owner_id ? null : d.owner_name?.trim() || null,
          deadline: d.deadline || null,
          priority: d.priority,
          source_context: d.source_context,
        })),
      });
      toast("success", `Saved ${drafts.length} task${drafts.length === 1 ? "" : "s"}`);
      await refresh();
      go("tasks");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">New meeting</h1>
        <p className="mt-1 text-sm text-zinc-500">Paste notes, extract action items, review them, then approve to publish to the team.</p>
      </div>

      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <Field label="Meeting title">
            <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.meetingTitle} placeholder="e.g. Sprint planning" />
          </Field>
          <Field label="Meeting date" hint="Used to resolve “Friday”, “tomorrow”…">
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value || todayIso())} required />
          </Field>
        </div>
        <Field label="Meeting notes" hint={`${notes.length.toLocaleString()} / ${LIMITS.notes.toLocaleString()} characters`}>
          <textarea
            className={cx(inputCls, "min-h-56 font-mono text-[13px] leading-relaxed")}
            value={notes}
            onChange={(e) => setNotes(e.target.value.slice(0, LIMITS.notes))}
            placeholder="Paste meeting notes here…"
          />
        </Field>
        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={extract} disabled={busy !== null}>
            {busy === "extract" ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {busy === "extract" ? "Extracting…" : "Extract action items"}
          </Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy !== null}>
            <Upload size={16} /> Upload .txt / .md
          </Button>
          <input ref={fileRef} type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          {!notes && (
            <Button variant="ghost" onClick={() => { setNotes(SAMPLE); if (!title) setTitle("Sprint planning"); }}>
              Use sample notes
            </Button>
          )}
        </div>
      </Card>

      {drafts && (
        <section className="space-y-3" aria-label="Review extracted tasks">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">Review {drafts.length} extracted task{drafts.length === 1 ? "" : "s"}</h2>
              <p className="text-xs text-zinc-500">
                {meta?.engine === "gemini" ? (
                  <span className="mr-1 rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700 ring-1 ring-indigo-200">AI · Gemini</span>
                ) : (
                  <span className="mr-1 rounded bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-700 ring-1 ring-zinc-300">Rule-based fallback (not AI)</span>
                )}
                Nothing is saved until you approve.
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() =>
                  setDrafts((d) => [
                    ...(d ?? []),
                    { key: crypto.randomUUID(), title: "", description: "", owner_id: null, owner_name: null, deadline: null, deadline_text: null, priority: "medium", source_context: "", is_group: false, check_deadline: false, needs_confirmation: false },
                  ])
                }
              >
                <Plus size={16} /> Add task
              </Button>
              <Button onClick={approve} disabled={busy !== null || drafts.length === 0}>
                {busy === "save" ? <Loader2 size={16} className="animate-spin" /> : <CheckCheck size={16} />} Approve & save
              </Button>
            </div>
          </div>
          {meta?.warning && <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{meta.warning}</p>}
          {drafts.length === 0 && (
            <Card className="p-6 text-center text-sm text-zinc-500">No action items were found. Add a task yourself if something was missed.</Card>
          )}
          {drafts.map((d) => {
            const needsOwner = !d.owner_id;
            const needsDeadline = !d.deadline;
            return (
              <Card key={d.key} className="p-4">
                <div className="grid gap-3 md:grid-cols-[1fr_200px_160px_120px_auto]">
                  <Field label="Task">
                    <input className={inputCls} value={d.title} maxLength={LIMITS.title} onChange={(e) => update(d.key, { title: e.target.value })} placeholder="What needs to be done" />
                  </Field>
                  <Field label="Owner">
                    <select
                      className={cx(inputCls, needsOwner && "border-amber-400")}
                      value={d.owner_id ?? ""}
                      onChange={(e) => update(d.key, { owner_id: e.target.value || null })}
                    >
                      <option value="">{d.owner_name ? `Unassigned (“${d.owner_name}”)` : "Unassigned"}</option>
                      {assignable.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Deadline">
                    <input type="date" className={cx(inputCls, needsDeadline && "border-amber-400")} value={d.deadline ?? ""} onChange={(e) => update(d.key, { deadline: e.target.value || null, check_deadline: false })} />
                  </Field>
                  <Field label="Priority">
                    <select className={inputCls} value={d.priority} onChange={(e) => update(d.key, { priority: e.target.value as Priority })}>
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p[0].toUpperCase() + p.slice(1)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="flex items-end">
                    <Button variant="ghost" aria-label="Remove task" title="Remove task" onClick={() => setDrafts((x) => x!.filter((y) => y.key !== d.key))}>
                      <Trash2 size={16} />
                    </Button>
                  </div>
                </div>
                <div className="mt-3">
                  <Field label="Description">
                    <input className={inputCls} value={d.description} maxLength={LIMITS.description} onChange={(e) => update(d.key, { description: e.target.value })} placeholder="Optional details" />
                  </Field>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  {needsOwner && (
                    <Warning>
                      {!d.owner_name ? "No owner mentioned" : d.is_group ? `“${d.owner_name}” is a group: choose one person` : `Not sure who “${d.owner_name}” is: choose a person`}
                    </Warning>
                  )}
                  {needsDeadline && <Warning>{d.deadline_text ? `Unclear deadline “${d.deadline_text}”: pick a date` : "No deadline mentioned"}</Warning>}
                  {d.check_deadline && <Warning>Check this date against the notes</Warning>}
                  {d.needs_confirmation && (
                    <>
                      <Warning>This source is not in the notes</Warning>
                      <button className="font-medium text-indigo-600 hover:underline" onClick={() => update(d.key, { needs_confirmation: false })}>
                        Keep it anyway
                      </button>
                    </>
                  )}
                  {d.deadline && d.deadline_text && <span className="text-zinc-500">Interpreted “{d.deadline_text}” from the meeting date</span>}
                  {d.source_context && (
                    <span className="inline-flex min-w-0 items-center gap-1 text-zinc-500">
                      <Quote size={12} className="shrink-0" /> <span className="truncate italic">{d.source_context}</span>
                    </span>
                  )}
                </div>
              </Card>
            );
          })}
          {possible.length > 0 && (
            <Card className="p-4">
              <h3 className="text-sm font-semibold text-zinc-900">Possible tasks we left out</h3>
              <p className="mt-0.5 text-xs text-zinc-500">The AI skipped these sentences, but they read like tasks.</p>
              <ul className="mt-2 divide-y divide-zinc-100">
                {possible.map((t) => (
                  <li key={t.source_context} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 text-sm text-zinc-700">{t.source_context}</span>
                    <Button
                      variant="secondary"
                      aria-label={`Add task: ${t.title}`}
                      onClick={() => {
                        setDrafts((d) => [...(d ?? []), toDraft(t, assignable)]);
                        setPossible((p) => p.filter((x) => x !== t));
                      }}
                    >
                      <Plus size={16} /> Add
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
      )}
    </div>
  );
}
