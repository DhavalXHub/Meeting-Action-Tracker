"use client";
import { useState } from "react";
import type { Notification, Task } from "@/lib/types";
import { useApp } from "./app-context";
import { RequestList } from "./requests";
import { TaskDialog } from "./task-dialog";
import { Button, cx, Empty, formatDate, formatMoment, PageHeader, SectionTitle } from "./ui";

const TEXT: Record<Notification["kind"], (n: Notification) => string> = {
  assigned: (n) => `${n.actor_name || "Someone"} gave you this task`,
  comment: (n) => `${n.actor_name || "Someone"} wrote a comment`,
  request: (n) => `${n.actor_name || "Someone"} asked for a change`,
  approved: (n) => `${n.actor_name || "An admin"} agreed to your request`,
  declined: (n) => `${n.actor_name || "An admin"} kept the task as it is`,
  due_soon: (n) => `Due ${n.about_date ? formatDate(n.about_date) : "soon"}`,
  overdue: (n) => `Was due ${n.about_date ? formatDate(n.about_date) : "earlier"}`,
};

export function UpdatesPage() {
  const { notifications, requests, isAdmin, tasks, store, act } = useApp();
  const [open, setOpen] = useState<Task | null>(null);
  const unread = notifications.some((n) => !n.read_at);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Updates" note="Assignments, comments, requests and reminders for you">
        {unread && (
          <Button variant="secondary" onClick={() => void act(() => store.markRead())}>
            Mark all as read
          </Button>
        )}
      </PageHeader>
      {isAdmin && requests.length > 0 && (
        <section className="mb-8">
          <SectionTitle count={requests.length}>Waiting for your answer</SectionTitle>
          <RequestList requests={requests} />
        </section>
      )}
      {notifications.length === 0 ? (
        <Empty title="No updates yet">Reminders arrive here the day before a deadline, and once if it passes.</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {notifications.map((n) => {
            const task = tasks.find((t) => t.id === n.task_id);
            return (
              <li key={n.id}>
                <button disabled={!task} onClick={() => setOpen(task!)} className="grid w-full grid-cols-[0.75rem_1fr_auto] items-baseline gap-x-2 py-3 text-left enabled:hover:bg-line/40">
                  <span aria-hidden className={cx("size-2 rounded-full", !n.read_at && "bg-ink")} />
                  <span className="min-w-0">
                    <span className={cx("block", n.read_at ? "" : "font-semibold")}>
                      {n.title}
                      {!n.read_at && <span className="sr-only"> (unread)</span>}
                    </span>
                    <span className={n.kind === "overdue" ? "text-danger" : "text-muted"}>{TEXT[n.kind](n)}</span>
                  </span>
                  <span className="pl-2 text-xs text-muted">{formatMoment(n.created_at)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open && <TaskDialog task={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
