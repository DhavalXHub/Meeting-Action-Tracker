"use client";
import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import { daysBetween, isOpen, isOverdue } from "@/lib/tasks";
import { PRIORITIES, STATUS_LABEL, STATUSES, type Priority, type Profile, type Status, type Task } from "@/lib/types";
import { useApp } from "./app-context";
import { Button, cx, fieldCls, formatDate } from "./ui";

export const capitalise = (s: string) => s[0].toUpperCase() + s.slice(1);

export function DueDate({ task }: { task: Task }) {
  const { today } = useApp();
  if (!task.deadline) return <span className="text-muted">No deadline</span>;
  if (!isOverdue(task, today)) return <span>{formatDate(task.deadline)}</span>;
  const late = daysBetween(task.deadline, today);
  return (
    <span className="font-medium text-danger">
      <span className="hidden sm:inline">{formatDate(task.deadline)}, </span>
      {late} {late === 1 ? "day" : "days"} late
    </span>
  );
}

/** What a list says about a task besides its owner and date. */
export function TaskNotes({ task, statusShown }: { task: Task; statusShown?: boolean }) {
  const steps = task.checklist.length;
  return (
    <>
      {task.status === "in_progress" && !statusShown && <span>In progress</span>}
      {task.status === "blocked" && <span className="font-medium text-ink">Blocked: {task.blocked_reason}</span>}
      {task.priority === "high" && isOpen(task) && <span className="font-medium text-ink">High priority</span>}
      {steps > 0 && isOpen(task) && (
        <span>
          {task.checklist.filter((c) => c.done).length} of {steps} steps
        </span>
      )}
    </>
  );
}

/** One tap completes a task; another reopens it. */
export function DoneButton({ task }: { task: Task }) {
  const { setStatus } = useApp();
  const done = !isOpen(task);
  return (
    <button aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`} onClick={() => void setStatus(task, done ? "pending" : "completed")} className="no-print group -m-1 flex size-11 shrink-0 items-center justify-center rounded-md">
      <span className={cx("flex size-5 items-center justify-center rounded-full border-2", done ? "border-ok bg-ok text-surface" : "border-field group-hover:border-ink")}>
        <Check size={12} strokeWidth={3} className={cx(!done && "opacity-0 group-hover:opacity-100")} />
      </span>
    </button>
  );
}

export function StatusSelect({ task }: { task: Task }) {
  const { setStatus } = useApp();
  return (
    <select aria-label={`Status of ${task.title}`} className={cx(fieldCls, "w-full px-2", task.status === "blocked" && "border-ink font-medium")} value={task.status} onChange={(e) => void setStatus(task, e.target.value as Status)}>
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {STATUS_LABEL[s]}
        </option>
      ))}
    </select>
  );
}

export function OwnerOptions({ profiles, unassigned = "Unassigned" }: { profiles: Profile[]; unassigned?: string }) {
  return (
    <>
      <option value="">{unassigned}</option>
      {profiles.map((p) => (
        <option key={p.id} value={p.id}>
          {p.full_name}
        </option>
      ))}
    </>
  );
}

export function PriorityOptions() {
  return PRIORITIES.map((p) => (
    <option key={p} value={p}>
      {capitalise(p)}
    </option>
  ));
}

export type BulkChange = { owner_id?: string; deadline?: string; priority?: Priority };

/** Sets owner, date or priority on every selected task at once. */
export function BulkBar({ count, onApply, onClear, children }: { count: number; onApply: (change: BulkChange) => void; onClear: () => void; children?: ReactNode }) {
  const { profiles } = useApp();
  const [change, setChange] = useState<BulkChange>({});
  const set = (key: keyof BulkChange, value: string) => 
    setChange((c) => {
      const next = { ...c, [key]: value };
      // A field that was cleared again must not be sent, or it would clear the tasks too.
      if (!value) delete next[key];
      return next;
    });
  return (
    <div role="group" aria-label="Change selected tasks" className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-md border border-ink bg-surface p-2">
      <span className="px-1 font-medium">{count} selected</span>
      <select aria-label="Set owner" className={fieldCls} value={change.owner_id ?? ""} onChange={(e) => set("owner_id", e.target.value)}>
        <OwnerOptions profiles={profiles} unassigned="Keep owner" />
      </select>
      <input aria-label="Set deadline" type="date" className={fieldCls} value={change.deadline ?? ""} onChange={(e) => set("deadline", e.target.value)} />
      <select aria-label="Set priority" className={fieldCls} value={change.priority ?? ""} onChange={(e) => set("priority", e.target.value)}>
        <option value="">Keep priority</option>
        <PriorityOptions />
      </select>
      <Button disabled={Object.keys(change).length === 0} onClick={() => onApply(change)}>
        Apply
      </Button>
      {children}
      <Button variant="quiet" onClick={onClear}>
        Clear
      </Button>
    </div>
  );
}
