"use client";
import Link from "next/link";
import { useState } from "react";
import { LIMITS, type Priority, type Status, STATUS_LABEL, STATUSES, type Task } from "@/lib/types";
import { useApp } from "./app-context";
import { DueDate, OwnerOptions, PriorityOptions, StatusSelect } from "./task-parts";
import { Button, Dialog, Field, fieldCls, useNotify } from "./ui";

export function TaskDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const { isAdmin, href, meetingOf } = useApp();
  return (
    <Dialog title={isAdmin ? "Edit task" : task.title} onClose={onClose}>
      {task.source_context && (
        <blockquote className="mb-4 font-serif text-base">
          <span className="bg-marker-soft box-decoration-clone">{task.source_context}</span>
        </blockquote>
      )}
      <p className="mb-4 text-muted">
        From{" "}
        <Link href={href(`/meetings/${task.meeting_id}`)} className="text-ink underline underline-offset-4">
          {meetingOf(task)}
        </Link>
      </p>
      {isAdmin ? <EditForm task={task} onClose={onClose} /> : <Details task={task} />}
    </Dialog>
  );
}

function Details({ task }: { task: Task }) {
  const { tasks } = useApp();
  const current = tasks.find((t) => t.id === task.id) ?? task;
  return (
    <div className="space-y-4">
      {task.description && <p>{task.description}</p>}
      <p>
        Due: <DueDate task={current} />
      </p>
      <StatusSelect task={current} />
    </div>
  );
}

function EditForm({ task, onClose }: { task: Task; onClose: () => void }) {
  const { profiles, updateTask, store, refresh } = useApp();
  const notify = useNotify();
  const [deleting, setDeleting] = useState(false);
  const full = `${fieldCls} w-full`;

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const owner_id = value("owner") || null;
    onClose();
    const saved = await updateTask(task, {
      title: value("title"),
      description: value("description"),
      owner_id,
      owner_name: owner_id ? null : task.owner_name,
      deadline: value("deadline") || null,
      priority: value("priority") as Priority,
      status: value("status") as Status,
    });
    if (saved) notify.done("Task saved");
  };
  const remove = async () => {
    try {
      await store.deleteTask(task.id);
      onClose();
      await refresh();
      notify.done("Task deleted");
    } catch (e) {
      notify.failed(e);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <Field label="Task">
        <input name="title" required pattern=".*\S.*" maxLength={LIMITS.title} defaultValue={task.title} className={full} />
      </Field>
      <Field label="Details">
        <textarea name="description" rows={3} maxLength={LIMITS.description} defaultValue={task.description} className={full} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Owner">
          <select name="owner" defaultValue={task.owner_id ?? ""} className={full}>
            <OwnerOptions profiles={profiles} unassigned={task.owner_name ? `Unassigned (${task.owner_name})` : "Unassigned"} />
          </select>
        </Field>
        <Field label="Deadline">
          <input name="deadline" type="date" defaultValue={task.deadline ?? ""} className={full} />
        </Field>
        <Field label="Priority">
          <select name="priority" defaultValue={task.priority} className={full}>
            <PriorityOptions />
          </select>
        </Field>
        <Field label="Status">
          <select name="status" defaultValue={task.status} className={full}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {deleting ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <p>Delete this task for good?</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setDeleting(false)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={remove}>
              Delete
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-between gap-2 border-t border-line pt-4">
          <Button variant="quiet" className="text-danger" onClick={() => setDeleting(true)}>
            Delete task
          </Button>
          <Button type="submit">Save</Button>
        </div>
      )}
    </form>
  );
}
