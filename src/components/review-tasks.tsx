"use client";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { similarOpenTask } from "@/lib/checks";
import type { Engine } from "@/lib/store";
import { type ItemKind, LIMITS, type Priority, type Task } from "@/lib/types";
import { useApp } from "./app-context";
import { BLANK, type Draft, type DraftItem, helpersOf, mergeDrafts, needsAttention, questionsFor, type Review, splitDraft, toDraft, undoStep, withOpenUpdate } from "./review";
import { SourceText } from "./source-text";
import { BulkBar, OwnerOptions, PriorityOptions } from "./task-parts";
import { Button, cx, Dialog, Field, fieldCls, formatDate, SectionTitle, useNotify } from "./ui";

const ENGINE: Record<Engine, string> = {
  gemini: "Found by Google Gemini and checked against your notes.",
  groq: "Found by an open model on Groq and checked against your notes.",
  "gemini-saved": "This is a saved Google Gemini answer for the sample notes. The demo does not call the AI.",
  "rule-based": "Found by simple rules, not AI, so check for anything missed.",
};
const SHORTCUTS = [
  ["J or ↓", "Next task"],
  ["K or ↑", "Previous task"],
  ["E", "Edit the task's words"],
  ["X", "Select the task"],
  ["Delete", "Remove the task (you can undo it)"],
  ["N", "Add a task"],
  ["?", "Show this list"],
];

type Props = { notes: string; date: string; review: Review; onChange: (update: (r: Review) => Partial<Review>) => void };

export function ReviewTasks({ notes, date, review, onChange }: Props) {
  const { profiles, tasks } = useApp();
  const notify = useNotify();
  const [active, setActive] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [help, setHelp] = useState(false);
  const { drafts, items, possible, engine, warning, summary } = review;

  const update = (keys: Set<string>, patch: Partial<Draft>) => onChange((r) => ({ drafts: r.drafts.map((d) => (keys.has(d.key) ? { ...d, ...patch } : d)) }));
  /** Replaces the task list and offers to take that step back. */
  const replace = (next: Draft[], message: string) => {
    onChange(() => ({ drafts: next }));
    notify.done(message, { label: "Undo", run: () => onChange((r) => ({ drafts: undoStep(r.drafts, drafts, next) })) });
  };
  const remove = (draft: Draft) => replace(drafts.filter((d) => d !== draft), `Removed: ${draft.title || "empty task"}`);
  const addTask = () => {
    const key = crypto.randomUUID();
    // On screen at once, so that nothing typed right after the shortcut is lost.
    flushSync(() => onChange((r) => ({ drafts: [...r.drafts, { ...BLANK, key }] })));
    focusTask(key, true);
  };
  const pick = (key: string, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(key);
    else next.delete(key);
    setPicked(next);
  };
  const focusTask = (key: string, words = false) => {
    setActive(key);
    const row = document.getElementById(`task-${key}`);
    row?.scrollIntoView({ block: "center" });
    (words ? row?.querySelector("textarea") : row)?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || target.closest("input, textarea, select, dialog, [contenteditable]")) return;
      const index = drafts.findIndex((d) => d.key === active);
      const current = drafts[index];
      const go = (to: number) => drafts[to] && focusTask(drafts[to].key);
      const actions: Record<string, (() => void) | undefined> = {
        j: () => go(index + 1), ArrowDown: () => go(index + 1), k: () => go(index - 1), ArrowUp: () => go(index - 1),
        e: current && (() => focusTask(current.key, true)), x: current && (() => pick(current.key, !picked.has(current.key))), Delete: current && (() => remove(current)),
        n: addTask, "?": () => setHelp(true),
      };
      const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!action) return;
      e.preventDefault();
      action();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const attention = drafts.filter((d) => needsAttention(withOpenUpdate(d, tasks))).length;
  const sources = [...drafts.map((d) => ({ key: d.key, text: d.source_context, label: `Task: ${d.title}` })), ...items.map((i) => ({ key: i.key, text: i.source_context, label: `${i.kind === "decision" ? "Decision" : "Question"}: ${i.body}` }))];

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="hidden self-start lg:sticky lg:top-8 lg:block">
        <SectionTitle>Notes</SectionTitle>
        <div className="py-4">
          <SourceText notes={notes} sources={sources} selected={active} onSelect={(key) => focusTask(key)} />
        </div>
      </section>
      <div className="space-y-10">
        <section>
          <SectionTitle count={drafts.length}>Tasks</SectionTitle>
          <p className="py-3 text-muted">
            {warning ?? ENGINE[engine]} {drafts.length > 0 && (attention ? `${attention} of ${drafts.length} ${attention === 1 ? "needs" : "need"} an answer from you. You can also save without one.` : "Every task has an owner and a date.")}{" "}
            <button className="hidden underline underline-offset-4 hover:text-ink md:inline" onClick={() => setHelp(true)}>
              Keyboard shortcuts
            </button>
          </p>
          {picked.size > 0 && (
            <BulkBar
              count={picked.size}
              onClear={() => setPicked(new Set())}
              onApply={(change) => {
                update(picked, { ...change, ...(change.deadline ? { check_deadline: false } : {}) });
                setPicked(new Set());
              }}
            >
              {picked.size > 1 && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    const list = drafts.filter((d) => picked.has(d.key));
                    replace(drafts.flatMap((d) => (d === list[0] ? [mergeDrafts(list)] : picked.has(d.key) ? [] : [d])), `Merged ${list.length} tasks into one`);
                    setPicked(new Set());
                  }}
                >
                  Merge
                </Button>
              )}
            </BulkBar>
          )}
          {drafts.length === 0 && <p className="border-y border-line py-8 text-center">No tasks were found in these notes. Add one yourself if something is missing.</p>}
          <ol className="divide-y divide-line">
            {drafts.map((d) => (
              <DraftTask
                key={d.key}
                draft={d}
                meetingDate={date}
                active={active === d.key}
                picked={picked.has(d.key)}
                onPick={(on) => pick(d.key, on)}
                onFocus={() => setActive(d.key)}
                onChange={(patch) => update(new Set([d.key]), patch)}
                onSplit={() => replace(drafts.flatMap((x) => (x === d ? splitDraft(d) : [x])), "Split into two tasks")}
                onRemove={() => remove(d)}
              />
            ))}
          </ol>
          <Button variant="secondary" className="mt-4" onClick={addTask}>
            <Plus size={16} /> Add a task
          </Button>
        </section>
        {possible.length > 0 && (
          <section>
            <SectionTitle count={possible.length}>Possible tasks we left out</SectionTitle>
            <ul className="divide-y divide-line">
              {possible.map((t) => (
                <li key={t.source_context} className="flex items-center justify-between gap-4 py-2">
                  <span className="font-serif text-base">{t.source_context}</span>
                  <Button variant="secondary" aria-label={`Add: ${t.title}`} onClick={() => onChange((r) => ({ drafts: [...r.drafts, toDraft(t, profiles)], possible: r.possible.filter((p) => p.source_context !== t.source_context) }))}>
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Items kind="decision" title="Decisions" items={items} active={active} onFocus={setActive} onChange={(change) => onChange((r) => ({ items: change(r.items) }))} />
        <Items kind="question" title="Open questions" items={items} active={active} onFocus={setActive} onChange={(change) => onChange((r) => ({ items: change(r.items) }))} />
        <section>
          <SectionTitle>Summary</SectionTitle>
          <Field label={summary && engine !== "rule-based" ? "Written by AI. Check it before you save." : "Optional. Shown on the meeting page and in recaps."} className="pt-3">
            <textarea rows={3} value={summary} maxLength={LIMITS.summary} onChange={(e) => onChange(() => ({ summary: e.target.value }))} className={`${fieldCls} field-sizing-content w-full py-2`} />
          </Field>
        </section>
      </div>
      {help && (
        <Dialog title="Keyboard shortcuts" onClose={() => setHelp(false)}>
          <dl className="divide-y divide-line">
            {SHORTCUTS.map(([keys, what]) => (
              <div key={keys} className="grid grid-cols-[6rem_1fr] py-2">
                <dt className="font-medium">{keys}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </Dialog>
      )}
    </div>
  );
}

type ItemsProps = { kind: ItemKind; title: string; items: DraftItem[]; active: string | null; onFocus: (key: string) => void; onChange: (change: (items: DraftItem[]) => DraftItem[]) => void };
function Items({ kind, title, items, active, onFocus, onChange }: ItemsProps) {
  const notify = useNotify();
  const mine = items.filter((i) => i.kind === kind);
  const change = (item: DraftItem, patch: Partial<DraftItem>) => onChange((list) => list.map((i) => (i.key === item.key ? { ...i, ...patch } : i)));
  return (
    <section>
      <SectionTitle count={mine.length}>{title}</SectionTitle>
      <ul className="divide-y divide-line">
        {mine.map((i) => (
          <li key={i.key} id={`task-${i.key}`} tabIndex={-1} onFocus={() => onFocus(i.key)} className={cx("border-l-4 py-3 pl-3", active === i.key ? "border-l-marker" : "border-l-transparent")}>
            <div className="flex items-start gap-2">
              <textarea aria-label={kind === "decision" ? "Decision" : "Question"} rows={1} value={i.body} maxLength={LIMITS.item} onChange={(e) => change(i, { body: e.target.value.replace(/\n/g, " ") })} className={`${fieldCls} field-sizing-content min-w-0 flex-1 resize-none py-2 md:py-1.5`} />
              <Button
                variant="quiet"
                className="px-3"
                aria-label={`Remove ${i.body || kind}`}
                onClick={() => {
                  const next = items.filter((x) => x !== i);
                  onChange((list) => list.filter((x) => x.key !== i.key));
                  notify.done(`Removed: ${i.body || kind}`, { label: "Undo", run: () => onChange((list) => undoStep(list, items, next)) });
                }}
              >
                <Trash2 size={16} />
              </Button>
            </div>
            {i.source_context && <p className={cx("mt-1 font-serif text-base", !i.unconfirmed && "lg:hidden")}>“{i.source_context}”</p>}
            {i.unconfirmed && <NotInNotes onKeep={() => change(i, { unconfirmed: false })} />}
          </li>
        ))}
      </ul>
      <button className="min-h-11 text-muted underline underline-offset-4 hover:text-ink md:min-h-9" onClick={() => onChange((list) => [...list, { key: crypto.randomUUID(), kind, body: "", source_context: "", unconfirmed: false }])}>
        Add {kind === "decision" ? "a decision" : "a question"}
      </button>
    </section>
  );
}

const NotInNotes = ({ onKeep }: { onKeep: () => void }) => (
  <p className="text-danger">
    This sentence is not in the notes.{" "}
    <button className="font-medium underline underline-offset-4" onClick={onKeep}>
      Keep it anyway
    </button>
  </p>
);

type DraftTaskProps = {
  draft: Draft;
  meetingDate: string;
  active: boolean;
  picked: boolean;
  onPick: (on: boolean) => void;
  onFocus: () => void;
  onChange: (patch: Partial<Draft>) => void;
  onSplit: () => void;
  onRemove: () => void;
};

function DraftTask({ draft, meetingDate, active, picked, onPick, onFocus, onChange, onSplit, onRemove }: DraftTaskProps) {
  const { tasks, profiles, ownerOf } = useApp();
  const d = withOpenUpdate(draft, tasks);
  const [details, setDetails] = useState(d.description !== "");
  const name = d.title || "new task";
  const questions = questionsFor(d);
  const helpers = helpersOf(d, profiles);
  const updating: Task | undefined = tasks.find((t) => t.id === d.update_id);
  const similar = updating ? null : similarOpenTask(d.title, tasks);
  const open = "border-ink border-2";
  return (
    <li id={`task-${d.key}`} tabIndex={-1} onFocus={onFocus} className={cx("border-l-4 py-4 pl-3 outline-none", active ? "border-l-marker" : "border-l-transparent")}>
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
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_10rem_7rem] lg:grid-cols-2 xl:grid-cols-[1fr_10rem_7rem]">
        <Field label="Owner" className="col-span-2 sm:col-span-1 lg:col-span-2 xl:col-span-1">
          <select value={d.owner_id ?? ""} onChange={(e) => onChange({ owner_id: e.target.value || null })} className={cx(fieldCls, "w-full", !d.owner_id && !updating && open)}>
            <OwnerOptions profiles={profiles} unassigned={updating ? `Keep ${ownerOf(updating)}` : "Unassigned"} />
          </select>
        </Field>
        <Field label="Deadline">
          <input type="date" value={d.deadline ?? ""} onChange={(e) => onChange({ deadline: e.target.value || null, check_deadline: false })} className={cx(fieldCls, "w-full", ((!d.deadline && !updating) || d.check_deadline) && open)} />
        </Field>
        <Field label="Priority">
          <select value={d.priority} onChange={(e) => onChange({ priority: e.target.value as Priority })} className={`${fieldCls} w-full`}>
            <PriorityOptions />
          </select>
        </Field>
      </div>
      {details && (
        <Field label="Details" className="mt-2">
          <textarea rows={1} value={d.description} maxLength={LIMITS.description} onChange={(e) => onChange({ description: e.target.value })} className={`${fieldCls} field-sizing-content w-full py-2 md:py-1.5`} />
        </Field>
      )}
      <div className="flex gap-4">
        {!details && (
          <button aria-label={`Add details to ${name}`} onClick={() => setDetails(true)} className="min-h-11 text-muted underline underline-offset-4 hover:text-ink md:min-h-8">
            Add details
          </button>
        )}
        <button aria-label={`Split in two: ${name}`} onClick={onSplit} className="min-h-11 text-muted underline underline-offset-4 hover:text-ink md:min-h-8">
          Split in two
        </button>
      </div>
      <div className="mt-1 space-y-1">
        {d.unconfirmed && <NotInNotes onKeep={() => onChange({ unconfirmed: false })} />}
        {questions.length > 0 && <p className="font-medium">{questions.join(" ")}</p>}
        {helpers && <p className="text-muted">Helping: {helpers}</p>}
        {d.deadline && d.said_deadline && !d.check_deadline && (
          <p className="text-muted">
            “{d.said_deadline}” counted from {formatDate(meetingDate)}
          </p>
        )}
        {similar && (
          <p>
            Looks like an open task: “{similar.title}” ({ownerOf(similar)}).{" "}
            <button className="font-medium underline underline-offset-4" onClick={() => onChange({ update_id: similar.id })}>
              Update that task instead
            </button>
          </p>
        )}
        {draft.update_id && !updating && <p>The task you chose to update is finished or deleted, so this will be added as a new task.</p>}
        {updating && (
          <p>
            This will update “{updating.title}” with the owner and date above, and note that it came up again.{" "}
            <button className="font-medium underline underline-offset-4" onClick={() => onChange({ update_id: null })}>
              Add it as a new task
            </button>
          </p>
        )}
      </div>
    </li>
  );
}
