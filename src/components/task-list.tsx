"use client";
import { useState } from "react";
import type { Task } from "@/lib/types";
import { useApp } from "./app-context";
import { TaskDialog } from "./task-dialog";
import { DoneButton, DueDate } from "./task-parts";
import { cx } from "./ui";

/** The compact list used by My work, the agenda and the overview. */
export function TaskList({ tasks, showOwner, note }: { tasks: Task[]; showOwner?: boolean; note?: (t: Task) => string | null }) {
  const { ownerOf, meetingOf } = useApp();
  const [open, setOpen] = useState<Task | null>(null);
  return (
    <>
      <ul className="divide-y divide-line">
        {tasks.map((t) => (
          <li key={t.id} className="flex items-start gap-2 py-2">
            <DoneButton task={t} />
            <button onClick={() => setOpen(t)} className="min-w-0 flex-1 py-1.5 text-left">
              <span className={cx("block text-base font-medium md:text-sm", t.status === "completed" && "text-muted line-through")}>{t.title}</span>
              <span className="mt-0.5 flex flex-wrap gap-x-3 text-muted">
                {showOwner && <span className={cx(!t.owner_id && "font-medium text-ink")}>{ownerOf(t)}</span>}
                <span>{meetingOf(t)}</span>
                {t.status === "in_progress" && <span>In progress</span>}
                {t.priority === "high" && t.status !== "completed" && <span className="font-medium text-ink">High priority</span>}
                {note?.(t) && <span>{note(t)}</span>}
              </span>
            </button>
            <span className="shrink-0 py-1.5 text-right">
              <DueDate task={t} />
            </span>
          </li>
        ))}
      </ul>
      {open && <TaskDialog task={open} onClose={() => setOpen(null)} />}
    </>
  );
}
