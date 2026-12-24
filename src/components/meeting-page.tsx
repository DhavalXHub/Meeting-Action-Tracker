"use client";
import { ClipboardCopy, Pencil } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { recapText } from "@/lib/export";
import { byDeadline } from "@/lib/tasks";
import { LIMITS, type Meeting } from "@/lib/types";
import { useApp } from "./app-context";
import { SourceText } from "./source-text";
import { TaskDialog } from "./task-dialog";
import { DoneButton, DueDate } from "./task-parts";
import { Button, buttonCls, cx, Dialog, Empty, Field, fieldCls, formatDate, PageHeader, SectionTitle, useNotify } from "./ui";

export function MeetingPage() {
  const { id } = useParams<{ id: string }>();
  const { meetings, tasks, isAdmin, ownerOf, href, store } = useApp();
  const notify = useNotify();
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState<{ text: string } | { error: string } | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let current = true;
    store.getNotes(id).then(
      (text) => current && setNotes({ text }),
      (e: Error) => current && setNotes({ error: e.message }),
    );
    return () => {
      current = false;
    };
  }, [store, id, isAdmin]);

  const meeting = meetings.find((m) => m.id === id);
  if (!meeting)
    return (
      <Empty title="This meeting is not here">
        <p>It may have been deleted, or it has no task for you.</p>
        <Link href={href("/meetings")} className={buttonCls("primary", "mt-4")}>
          See all meetings
        </Link>
      </Empty>
    );
  const its = tasks.filter((t) => t.meeting_id === id).sort(byDeadline);
  const copyRecap = () =>
    navigator.clipboard.writeText(recapText(meeting, its, ownerOf, formatDate)).then(() => notify.done("Recap copied. It leaves out the original notes."), notify.failed);

  return (
    <>
      <PageHeader title={meeting.title} note={formatDate(meeting.meeting_date)}>
        <Button variant="secondary" onClick={() => void copyRecap()}>
          <ClipboardCopy size={16} /> Copy recap
        </Button>
        {isAdmin && (
          <Button variant="secondary" onClick={() => setEditing(true)}>
            <Pencil size={16} /> Edit
          </Button>
        )}
      </PageHeader>
      <div className={cx("grid gap-10", isAdmin && "lg:grid-cols-2")}>
        <section className="lg:order-last">
          <SectionTitle count={its.length}>Tasks</SectionTitle>
          {its.length === 0 && <p className="py-4 text-muted">This meeting ended without tasks.</p>}
          <ul className="divide-y divide-line">
            {its.map((t) => (
              <li key={t.id} onMouseEnter={() => setSelected(t.id)} onFocus={() => setSelected(t.id)} className={cx("flex items-start gap-2 border-l-4 py-2 pl-2", isAdmin && selected === t.id ? "border-l-marker" : "border-l-transparent")}>
                <DoneButton task={t} />
                <button onClick={() => setOpen(t.id)} className="min-w-0 flex-1 py-1.5 text-left">
                  <span className={cx("block font-medium", t.status === "completed" && "text-muted line-through")}>{t.title}</span>
                  <span className="flex flex-wrap gap-x-3 text-muted">
                    <span className={cx(!t.owner_id && "font-medium text-ink")}>{ownerOf(t)}</span>
                    <DueDate task={t} />
                  </span>
                  {t.source_context && <span className={cx("mt-1 block font-serif text-base", isAdmin && "lg:hidden")}>“{t.source_context}”</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
        {isAdmin && (
          <section>
            <SectionTitle>Notes</SectionTitle>
            <div className="py-4">
              {notes === null && <p className="text-muted">Loading the notes</p>}
              {notes && "error" in notes && <p className="text-danger">The notes could not be loaded. {notes.error}</p>}
              {notes && "text" in notes && (notes.text ? <SourceText notes={notes.text} sources={its.map((t) => ({ key: t.id, text: t.source_context, label: t.title }))} selected={selected} onSelect={setSelected} /> : <p className="text-muted">No notes were saved.</p>)}
            </div>
          </section>
        )}
      </div>
      {open && its.some((t) => t.id === open) && <TaskDialog task={its.find((t) => t.id === open)!} onClose={() => setOpen(null)} />}
      {editing && <EditMeeting meeting={meeting} taskCount={its.length} onClose={() => setEditing(false)} />}
    </>
  );
}

function EditMeeting({ meeting, taskCount, onClose }: { meeting: Meeting; taskCount: number; onClose: () => void }) {
  const { store, refresh, href } = useApp();
  const router = useRouter();
  const notify = useNotify();
  const [deleting, setDeleting] = useState(false);
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await store.updateMeeting(meeting.id, { title: String(form.get("title")).trim(), meeting_date: String(form.get("date")) });
      await refresh();
      onClose();
      notify.done("Meeting saved");
    } catch (error) {
      notify.failed(error);
    }
  };
  const remove = async () => {
    try {
      await store.deleteMeeting(meeting.id);
      router.replace(href("/meetings"));
      await refresh();
      notify.done("Meeting deleted");
    } catch (error) {
      notify.failed(error);
    }
  };
  return (
    <Dialog title={deleting ? "Delete this meeting?" : "Edit meeting"} onClose={onClose}>
      {deleting ? (
        <>
          <p>
            “{meeting.title}”, its notes{taskCount > 0 && ` and its ${taskCount} ${taskCount === 1 ? "task" : "tasks"}`} will be deleted for everyone. This cannot be undone.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleting(false)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={remove}>
              Delete meeting
            </Button>
          </div>
        </>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <Field label="Title">
            <input name="title" required pattern=".*\S.*" maxLength={LIMITS.meetingTitle} defaultValue={meeting.title} className={`${fieldCls} w-full`} />
          </Field>
          <Field label="Date" hint="Task deadlines stay as they are">
            <input name="date" type="date" required defaultValue={meeting.meeting_date} className={fieldCls} />
          </Field>
          <div className="flex justify-between gap-2 border-t border-line pt-4">
            <Button variant="quiet" className="text-danger" onClick={() => setDeleting(true)}>
              Delete meeting
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
