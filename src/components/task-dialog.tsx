"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { isOpen } from "@/lib/tasks";
import { LIMITS, type Comment, type Priority, type Status, STATUS_LABEL, STATUSES, type Task, type TaskEvent, type TaskPatch } from "@/lib/types";
import { useApp } from "./app-context";
import { RequestList } from "./requests";
import { capitalise, DueDate, OwnerOptions, PriorityOptions, StatusSelect } from "./task-parts";
import { Alert, Button, cx, Dialog, Field, fieldCls, formatDate, formatMoment, useNotify } from "./ui";

const full = `${fieldCls} w-full`;

/** Everything about one task. Lists open it with the task they know; the dialog follows later changes. */
export function TaskDialog({ task: opened, onClose }: { task: Task; onClose: () => void }) {
  const { tasks, requests, isAdmin, me, href, meetingOf } = useApp();
  const task = tasks.find((t) => t.id === opened.id) ?? opened;
  const mine = task.owner_id === me.id;
  // People may edit a task they wrote for themselves. Everything else about a task is an admin's to change.
  const canEdit = isAdmin || (mine && task.created_by === me.id && !task.meeting_id);
  const asked = requests.filter((r) => r.task_id === task.id);
  const from = meetingOf(task);
  return (
    <Dialog title={canEdit ? "Edit task" : task.title} onClose={onClose}>
      {task.source_context && (
        <blockquote className="mb-4 font-serif text-base">
          <span className="bg-marker-soft box-decoration-clone">{task.source_context}</span>
        </blockquote>
      )}
      {from && (
        <p className="mb-4 text-muted">
          From{" "}
          <Link href={href(`/meetings/${task.meeting_id}`)} className="text-ink underline underline-offset-4">
            {from}
          </Link>
          {task.date_changes > 0 && `. The deadline moved ${task.date_changes === 1 ? "once" : `${task.date_changes} times`}.`}
        </p>
      )}
      {isAdmin && asked.length > 0 && (
        <div className="mb-4 rounded-md border border-ink px-3">
          <RequestList requests={asked} />
        </div>
      )}
      {canEdit ? <EditForm task={task} onClose={onClose} /> : <Details task={task} />}
      {mine && isOpen(task) && !canEdit && <OwnerChoices task={task} waiting={asked[0]?.kind} />}
      {(canEdit || mine || task.checklist.length > 0) && <Checklist task={task} canEdit={canEdit || mine} />}
      <Discussion task={task} />
    </Dialog>
  );
}

/** Web addresses in details and comments become links. Everything else stays plain text. */
function WithLinks({ text }: { text: string }) {
  return text.split(/(https?:\/\/[^\s<>"')\]]+)/).map((part, i) =>
    i % 2 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline underline-offset-4">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function Details({ task }: { task: Task }) {
  const { ownerOf } = useApp();
  return (
    <div className="space-y-3">
      {task.description && (
        <p className="whitespace-pre-wrap">
          <WithLinks text={task.description} />
        </p>
      )}
      <p>
        {ownerOf(task)}
        {task.helpers && `, with ${task.helpers}`}. Due: <DueDate task={task} />
      </p>
      {task.status === "blocked" && <p>Blocked: {task.blocked_reason}</p>}
      <StatusSelect task={task} />
    </div>
  );
}

/** A member can accept a task, ask for a new date, or say it is not theirs. */
function OwnerChoices({ task, waiting }: { task: Task; waiting?: "new_date" | "not_mine" }) {
  const { store, act, updateTask } = useApp();
  const [asking, setAsking] = useState<"new_date" | "not_mine" | null>(null);
  if (waiting) return <p className="mt-4 border-t border-line pt-4 text-muted">{waiting === "new_date" ? "You asked for a new date." : "You said this is not yours."} An admin has to answer.</p>;
  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const reason = String(form.get("reason")).trim();
    const sent = await act(() => store.askForChange(task.id, asking === "new_date" ? { kind: "new_date", new_deadline: String(form.get("date")), reason } : { kind: "not_mine", reason }), "Sent to the admins");
    if (sent) setAsking(null);
  };
  if (!asking)
    return (
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        {task.accepted_at ? (
          <p className="self-center text-muted">You accepted this on {formatDate(task.accepted_at)}.</p>
        ) : (
          <Button onClick={() => void updateTask(task, { accepted: true })}>Accept</Button>
        )}
        <Button variant="secondary" onClick={() => setAsking("new_date")}>
          Ask for a new date
        </Button>
        <Button variant="secondary" onClick={() => setAsking("not_mine")}>
          Not mine
        </Button>
      </div>
    );
  return (
    <form onSubmit={send} className="mt-4 space-y-3 border-t border-line pt-4">
      {asking === "new_date" && (
        <Field label="New date">
          <input name="date" type="date" required defaultValue={task.deadline ?? ""} className={fieldCls} />
        </Field>
      )}
      <Field label="Reason">
        <input name="reason" required pattern=".*\S.*" maxLength={LIMITS.reason} placeholder={asking === "new_date" ? "Why it needs more time" : "Who it belongs to, if you know"} className={full} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setAsking(null)}>
          Cancel
        </Button>
        <Button type="submit">Send to admins</Button>
      </div>
    </form>
  );
}

function Checklist({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const { updateTask } = useApp();
  const list = task.checklist;
  const save = (checklist: Task["checklist"]) => void updateTask(task, { checklist });
  return (
    <section className="mt-5 border-t border-line pt-4">
      <h3 className="font-semibold">
        Steps {list.length > 0 && <span className="text-xs font-normal text-muted">{list.filter((c) => c.done).length} of {list.length} done</span>}
      </h3>
      <ul>
        {list.map((step, i) => (
          <li key={`${i}-${step.text}`} className="flex items-center gap-1">
            <label className="flex min-h-11 flex-1 items-center gap-2.5 md:min-h-8">
              <input type="checkbox" className="size-4 accent-ink" checked={step.done} disabled={!canEdit} onChange={(e) => save(list.with(i, { ...step, done: e.target.checked }))} />
              <span className={cx(step.done && "text-muted line-through")}>{step.text}</span>
            </label>
            {canEdit && (
              <button aria-label={`Remove step: ${step.text}`} className="min-h-11 px-2 text-muted underline underline-offset-4 hover:text-ink md:min-h-8" onClick={() => save(list.toSpliced(i, 1))}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && list.length < LIMITS.checklist && (
        <form
          className="mt-1 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const input = e.currentTarget.elements.namedItem("step") as HTMLInputElement;
            if (!input.value.trim()) return;
            save([...list, { text: input.value.trim(), done: false }]);
            input.value = "";
          }}
        >
          <input name="step" aria-label="New step" placeholder="Add a step" maxLength={200} className={`${fieldCls} min-w-0 flex-1`} />
          <Button type="submit" variant="secondary">
            Add
          </Button>
        </form>
      )}
    </section>
  );
}

function describe(e: TaskEvent): string {
  const show = (value: string | null) => {
    if (!value) return "none";
    if (e.field === "deadline") return formatDate(value);
    return e.field === "status" ? (STATUS_LABEL[value as Status]?.toLowerCase() ?? value) : e.field === "priority" ? value : `“${value}”`;
  };
  if (e.field === "created") return "added the task";
  if (e.field === "description") return "changed the details";
  if (e.field === "owner") return e.new_value ? `gave it to ${e.new_value}` : `took it back from ${e.old_value ?? "its owner"}`;
  return `changed the ${e.field} from ${show(e.old_value)} to ${show(e.new_value)}`;
}

function Discussion({ task }: { task: Task }) {
  const { store, me, isAdmin } = useApp();
  const notify = useNotify();
  const [detail, setDetail] = useState<{ comments: Comment[]; events: TaskEvent[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setDetail(await store.taskDetail(task.id));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The comments could not be loaded.");
    }
  }, [store, task.id]);
  useEffect(() => {
    // Loads again whenever the task changes, so the history is never behind. State changes after the request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, task.updated_at]);

  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem("comment") as HTMLTextAreaElement;
    const body = input.value.trim();
    if (!body) return;
    try {
      await store.addComment(task.id, body);
      input.value = "";
      await load();
    } catch (error) {
      notify.failed(error);
    }
  };
  const remove = async (id: string) => {
    try {
      await store.deleteComment(id);
      await load();
    } catch (error) {
      notify.failed(error);
    }
  };
  return (
    <section className="mt-5 border-t border-line pt-4">
      <h3 className="font-semibold">Comments</h3>
      {error && <Alert>{error}</Alert>}
      <ul className="divide-y divide-line">
        {detail?.comments.map((c) => (
          <li key={c.id} className="py-2.5">
            <p className="flex items-baseline gap-2 text-xs text-muted">
              <span className="font-medium text-ink">{c.author_name || "Former member"}</span> {formatMoment(c.created_at)}
              {(isAdmin || c.author_id === me.id) && (
                <button aria-label={`Delete comment by ${c.author_name}`} className="ml-auto underline underline-offset-4 hover:text-ink" onClick={() => void remove(c.id)}>
                  Delete
                </button>
              )}
            </p>
            <p className="whitespace-pre-wrap">
              <WithLinks text={c.body} />
            </p>
          </li>
        ))}
      </ul>
      <form onSubmit={send} className="mt-2 flex items-end gap-2">
        <textarea name="comment" rows={1} aria-label="Write a comment" placeholder="Write a comment" maxLength={LIMITS.comment} className={`${fieldCls} field-sizing-content min-w-0 flex-1 resize-none py-2 md:py-1.5`} />
        <Button type="submit" variant="secondary">
          Send
        </Button>
      </form>
      {detail && detail.events.length > 0 && (
        <details className="mt-4">
          <summary className="py-1 text-muted">History ({detail.events.length})</summary>
          <ol className="mt-1 space-y-1">
            {detail.events.toReversed().map((e) => (
              <li key={e.id} className="grid grid-cols-[6.5rem_1fr] gap-2">
                <span className="text-muted">{formatMoment(e.created_at)}</span>
                <span>
                  {e.actor_name || "Someone"} {describe(e)}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

/** The fields an admin edits, shared by new and existing tasks. */
function TaskFields({ task, withOwner }: { task?: Task; withOwner: boolean }) {
  const { profiles } = useApp();
  return (
    <>
      <Field label="Task">
        <input name="title" required pattern=".*\S.*" maxLength={LIMITS.title} defaultValue={task?.title} className={full} />
      </Field>
      <Field label="Details" hint="Web addresses become links">
        <textarea name="description" rows={2} maxLength={LIMITS.description} defaultValue={task?.description} className={full} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {withOwner && (
          <>
            <Field label="Owner">
              <select name="owner" defaultValue={task?.owner_id ?? ""} className={full}>
                <OwnerOptions profiles={profiles} unassigned={task?.owner_name ? `Unassigned (${task.owner_name})` : "Unassigned"} />
              </select>
            </Field>
            <Field label="Helpers">
              <input name="helpers" maxLength={300} defaultValue={task?.helpers} className={full} />
            </Field>
          </>
        )}
        <Field label="Deadline">
          <input name="deadline" type="date" defaultValue={task?.deadline ?? ""} className={full} />
        </Field>
        <Field label="Priority">
          <select name="priority" defaultValue={task?.priority ?? "medium"} className={full}>
            <PriorityOptions />
          </select>
        </Field>
      </div>
    </>
  );
}
function readFields(form: FormData) {
  const value = (name: string) => String(form.get(name) ?? "").trim();
  return { value, fields: { title: value("title"), description: value("description"), deadline: value("deadline") || null, priority: value("priority") as Priority } };
}

function EditForm({ task, onClose }: { task: Task; onClose: () => void }) {
  const { isAdmin, updateTask, store, act } = useApp();
  const notify = useNotify();
  const [deleting, setDeleting] = useState(false);
  const [status, setStatus] = useState(task.status);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { value, fields } = readFields(new FormData(e.currentTarget));
    const owner_id = value("owner") || null;
    const wanted: TaskPatch = { ...fields, status, blocked_reason: status === "blocked" ? value("reason") : "", ...(isAdmin && { owner_id, owner_name: owner_id ? null : task.owner_name, helpers: value("helpers") }) };
    // Sends only what changed, so two people editing different fields do not undo each other.
    const patch = Object.fromEntries(Object.entries(wanted).filter(([key, v]) => task[key as keyof Task] !== v)) as TaskPatch;
    if (patch.blocked_reason && !patch.status) patch.status = "blocked";
    onClose();
    if (Object.keys(patch).length > 0 && (await updateTask(task, patch))) notify.done("Task saved");
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <TaskFields task={task} withOwner={isAdmin} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Status">
          <select value={status} onChange={(e) => setStatus(e.target.value as Status)} className={full}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        {status === "blocked" && (
          <Field label="What is blocking it">
            <input name="reason" required pattern=".*\S.*" maxLength={LIMITS.reason} defaultValue={task.blocked_reason} className={full} />
          </Field>
        )}
      </div>
      {deleting ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <p>Delete this task, its comments and history for good?</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setDeleting(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                onClose();
                void act(() => store.deleteTask(task.id), "Task deleted");
              }}
            >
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

/** A task that did not come from a meeting. Members can only write down their own. */
export function NewTaskDialog({ forMe = false, onClose }: { forMe?: boolean; onClose: () => void }) {
  const { isAdmin, me, store, act } = useApp();
  const withOwner = isAdmin && !forMe;
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { value, fields } = readFields(new FormData(e.currentTarget));
    if (await act(() => store.createTask({ ...fields, owner_id: withOwner ? value("owner") || null : me.id, helpers: value("helpers") }), `${capitalise(fields.title)} added`)) onClose();
  };
  return (
    <Dialog title="New task" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <TaskFields withOwner={withOwner} />
        <div className="flex justify-end border-t border-line pt-4">
          <Button type="submit">Add task</Button>
        </div>
      </form>
    </Dialog>
  );
}
