"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { similarOpenTask } from "@/lib/checks";
import { matchProfile } from "@/lib/people";
import type { Engine } from "@/lib/store";
import { LIMITS, type ExtractedTask, type Priority, type Profile } from "@/lib/types";
import { useApp } from "./app-context";
import { SourceText } from "./source-text";
import { BulkBar, OwnerOptions, PriorityOptions } from "./task-parts";
import { Button, cx, Field, fieldCls, formatDate, SectionTitle, useNotify } from "./ui";

export type Draft = {
  key: string;
  title: string;
  description: string;
  owner_id: string | null;
  /** The name or group in the notes, when it could not be matched to one person. */
  said_owner: string | null;
  is_group: boolean;
  deadline: string | null;
  said_deadline: string | null;
  priority: Priority;
  source_context: string;
  check_deadline: boolean;
  /** The source is not in the notes, so a person has to confirm the task. */
  unconfirmed: boolean;
};
type Review = { drafts: Draft[]; possible: ExtractedTask[]; engine: Engine; warning?: string };

const ENGINE: Record<Engine, string> = {
  gemini: "Found by Google Gemini and checked against your notes.",
  "gemini-saved": "This is a saved Google Gemini answer for the sample notes. The demo does not call the AI.",
  "rule-based": "Found by simple rules, not AI, so check for anything missed.",
};

export function toDraft(t: ExtractedTask, profiles: Profile[]): Draft {
  const person = matchProfile(t.owner_name, profiles);
  return {
    key: crypto.randomUUID(),
    title: t.title,
    description: t.description,
    owner_id: person?.id ?? null,
    said_owner: person ? null : (t.owner_name ?? t.owner_group),
    is_group: !t.owner_name && !!t.owner_group,
    deadline: t.deadline,
    said_deadline: t.deadline_text,
    priority: t.priority,
    source_context: t.source_context,
    check_deadline: t.flags.includes("check_deadline"),
    unconfirmed: t.flags.includes("source_not_found"),
  };
}

const BLANK: Omit<Draft, "key"> = { title: "", description: "", owner_id: null, said_owner: null, is_group: false, deadline: null, said_deadline: null, priority: "medium", source_context: "", check_deadline: false, unconfirmed: false };

function questionsFor(d: Draft): string[] {
  const list: string[] = [];
  if (!d.owner_id) list.push(!d.said_owner ? "Nobody was named as the owner." : d.is_group ? `“${d.said_owner}” is a group. Who is responsible?` : `Who is “${d.said_owner}”?`);
  if (!d.deadline) list.push(d.said_deadline ? `When is “${d.said_deadline}”?` : "No deadline was mentioned.");
  if (d.check_deadline) list.push("Check this date against the notes.");
  return list;
}
export const needsAttention = (d: Draft) => d.unconfirmed || questionsFor(d).length > 0;

export function ReviewTasks({ notes, date, review, onChange }: { notes: string; date: string; review: Review; onChange: (update: (r: Review) => Partial<Review>) => void }) {
  const { profiles } = useApp();
  const notify = useNotify();
  const [active, setActive] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const { drafts, possible, engine, warning } = review;

  const update = (keys: Set<string>, patch: Partial<Draft>) => onChange((r) => ({ drafts: r.drafts.map((d) => (keys.has(d.key) ? { ...d, ...patch } : d)) }));
  const remove = (draft: Draft) => {
    const index = drafts.indexOf(draft);
    onChange((r) => ({ drafts: r.drafts.filter((d) => d.key !== draft.key) }));
    notify.done(`Removed: ${draft.title || "empty task"}`, { label: "Undo", run: () => onChange((r) => ({ drafts: r.drafts.toSpliced(index, 0, draft) })) });
  };
  const chooseFromNotes = (key: string) => {
    setActive(key);
    document.getElementById(`task-${key}`)?.scrollIntoView({ block: "center" });
  };
  const attention = drafts.filter(needsAttention).length;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="hidden self-start lg:sticky lg:top-8 lg:block">
        <SectionTitle>Notes</SectionTitle>
        <div className="py-4">
          <SourceText notes={notes} sources={drafts.map((d) => ({ key: d.key, text: d.source_context, label: d.title }))} selected={active} onSelect={chooseFromNotes} />
        </div>
      </section>
      <section>
        <SectionTitle count={drafts.length}>Tasks</SectionTitle>
        <p className="py-3 text-muted">
          {warning ?? ENGINE[engine]} {drafts.length > 0 && (attention ? `${attention} of ${drafts.length} need an answer from you, or can be saved as they are.` : "Every task has an owner and a date.")}
        </p>
        {picked.size > 0 && (
          <BulkBar
            count={picked.size}
            onClear={() => setPicked(new Set())}
            onApply={(change) => {
              update(picked, { ...change, ...(change.deadline ? { check_deadline: false } : {}) });
              setPicked(new Set());
            }}
          />
        )}
        {drafts.length === 0 && <p className="border-y border-line py-8 text-center">No tasks were found in these notes. Add one yourself if something is missing.</p>}
        <ol className="divide-y divide-line">
          {drafts.map((d) => (
            <DraftTask
              key={d.key}
              draft={d}
              meetingDate={date}
              profiles={profiles}
              active={active === d.key}
              picked={picked.has(d.key)}
              onPick={(on) => {
                const next = new Set(picked);
                if (on) next.add(d.key);
                else next.delete(d.key);
                setPicked(next);
              }}
              onFocus={() => setActive(d.key)}
              onChange={(patch) => update(new Set([d.key]), patch)}
              onRemove={() => remove(d)}
            />
          ))}
        </ol>
        <Button variant="secondary" className="mt-4" onClick={() => onChange((r) => ({ drafts: [...r.drafts, { ...BLANK, key: crypto.randomUUID() }] }))}>
          <Plus size={16} /> Add a task
        </Button>
        {possible.length > 0 && (
          <div className="mt-10">
            <SectionTitle count={possible.length}>Possible tasks we left out</SectionTitle>
            <ul className="divide-y divide-line">
              {possible.map((t) => (
                <li key={t.source_context} className="flex items-center justify-between gap-4 py-2">
                  <span className="font-serif text-base">{t.source_context}</span>
                  <Button variant="secondary" aria-label={`Add task: ${t.title}`} onClick={() => onChange((r) => ({ drafts: [...r.drafts, toDraft(t, profiles)], possible: r.possible.filter((p) => p.source_context !== t.source_context) }))}>
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

type DraftTaskProps = {
  draft: Draft;
  meetingDate: string;
  profiles: Profile[];
  active: boolean;
  picked: boolean;
  onPick: (on: boolean) => void;
  onFocus: () => void;
  onChange: (patch: Partial<Draft>) => void;
  onRemove: () => void;
};

function DraftTask({ draft: d, meetingDate, profiles, active, picked, onPick, onFocus, onChange, onRemove }: DraftTaskProps) {
  const { tasks, ownerOf } = useApp();
  const [details, setDetails] = useState(d.description !== "");
  const name = d.title || "new task";
  const questions = questionsFor(d);
  const similar = similarOpenTask(d.title, tasks);
  const open = "border-ink border-2";
  return (
    <li id={`task-${d.key}`} onFocus={onFocus} className={cx("border-l-4 py-4 pl-3", active ? "border-l-marker" : "border-l-transparent")}>
      <div className="flex items-start gap-2">
        <label className="-ml-2 flex size-11 shrink-0 items-center justify-center md:size-9">
          <input type="checkbox" className="size-4 accent-ink" aria-label={`Select ${name}`} checked={picked} onChange={(e) => onPick(e.target.checked)} />
        </label>
        <textarea aria-label="Task" rows={1} value={d.title} maxLength={LIMITS.title} placeholder="What needs to be done" onChange={(e) => onChange({ title: e.target.value.replace(/\n/g, " ") })} className={`${fieldCls} field-sizing-content min-w-0 flex-1 resize-none py-2 font-medium md:py-1.5`} />
        <Button variant="quiet" className="px-3" aria-label={`Remove ${name}`} onClick={onRemove}>
          <Trash2 size={16} />
        </Button>
      </div>
      {d.source_context && <p className={cx("mt-2 font-serif text-base", !d.unconfirmed && "lg:hidden")}>“{d.source_context}”</p>}
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_10rem_7rem]">
        <Field label="Owner" className="col-span-2 sm:col-span-1">
          <select value={d.owner_id ?? ""} onChange={(e) => onChange({ owner_id: e.target.value || null })} className={cx(fieldCls, "w-full", !d.owner_id && open)}>
            <OwnerOptions profiles={profiles} />
          </select>
        </Field>
        <Field label="Deadline">
          <input type="date" value={d.deadline ?? ""} onChange={(e) => onChange({ deadline: e.target.value || null, check_deadline: false })} className={cx(fieldCls, "w-full", (!d.deadline || d.check_deadline) && open)} />
        </Field>
        <Field label="Priority">
          <select value={d.priority} onChange={(e) => onChange({ priority: e.target.value as Priority })} className={`${fieldCls} w-full`}>
            <PriorityOptions />
          </select>
        </Field>
      </div>
      {details ? (
        <Field label="Details" className="mt-2">
          <input value={d.description} maxLength={LIMITS.description} onChange={(e) => onChange({ description: e.target.value })} className={`${fieldCls} w-full`} />
        </Field>
      ) : (
        <button aria-label={`Add details to ${name}`} onClick={() => setDetails(true)} className="min-h-11 text-muted underline underline-offset-4 hover:text-ink md:min-h-8">
          Add details
        </button>
      )}
      <div className="mt-2 space-y-1">
        {d.unconfirmed && (
          <p className="text-danger">
            This sentence is not in the notes.{" "}
            <button className="font-medium underline underline-offset-4" onClick={() => onChange({ unconfirmed: false })}>
              Keep the task anyway
            </button>
          </p>
        )}
        {questions.length > 0 && <p className="font-medium">{questions.join(" ")}</p>}
        {d.deadline && d.said_deadline && !d.check_deadline && (
          <p className="text-muted">
            “{d.said_deadline}” counted from {formatDate(meetingDate)}
          </p>
        )}
        {similar && (
          <p>
            Looks like an open task: “{similar.title}” ({ownerOf(similar)}). Remove this one if it is the same work.
          </p>
        )}
      </div>
    </li>
  );
}
