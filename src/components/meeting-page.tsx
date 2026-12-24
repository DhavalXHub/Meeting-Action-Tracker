"use client";
import { ClipboardCopy, Link2, Pencil } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { normalise, similarOpenTask } from "@/lib/checks";
import { recapText } from "@/lib/export";
import { isLive } from "@/lib/live-store";
import type { MeetingDetail } from "@/lib/store";
import { byDeadline } from "@/lib/tasks";
import { LIMITS, type Meeting } from "@/lib/types";
import { useApp } from "./app-context";
import { ItemList } from "./item-list";
import { PeoplePicker } from "./people-picker";
import { approved, countText, type Review, toReview } from "./review";
import { ReviewTasks } from "./review-tasks";
import { ShareDialog } from "./share-dialog";
import { SourceText } from "./source-text";
import { TaskDialog } from "./task-dialog";
import { DoneButton, DueDate, TaskNotes } from "./task-parts";
import { Alert, Button, buttonCls, cx, Dialog, Empty, Field, fieldCls, formatDate, PageHeader, SectionTitle, useNotify } from "./ui";

export function MeetingPage() {
  const { id } = useParams<{ id: string }>();
  const { meetings, tasks, items, profiles, isAdmin, ownerOf, href, store, act } = useApp();
  const notify = useNotify();
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"edit" | "share" | null>(null);
  const [detail, setDetail] = useState<MeetingDetail | { error: string } | null>(null);
  const [again, setAgain] = useState<Review | "reading" | null>(null);

  const load = useCallback(
    () =>
      store.meetingDetail(id).then(setDetail, (e: Error) => setDetail({ error: e.message })),
    [store, id],
  );
  useEffect(() => void load(), [load]);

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
  const found = items.filter((i) => i.meeting_id === id);
  const decisions = found.filter((i) => i.kind === "decision");
  const questions = found.filter((i) => i.kind === "question");
  const notes = detail && "notes" in detail ? detail.notes : null;
  const present = detail && "people" in detail ? detail.people.flatMap((p) => profiles.find((x) => x.id === p)?.full_name ?? []) : [];

  const copyRecap = () => navigator.clipboard.writeText(recapText(meeting, found, its, ownerOf, formatDate)).then(() => notify.done("Recap copied. It leaves out the original notes."), notify.failed);
  const archive = (archived: boolean) =>
    void act(() => store.updateMeeting(id, { archived })).then((ok) => ok && notify.done(archived ? "Meeting archived. Its tasks stay open." : "Meeting is back in the list", { label: "Undo", run: () => void act(() => store.updateMeeting(id, { archived: !archived })) }));

  /** Reads the saved notes again and offers only what is not here yet. */
  const readAgain = async () => {
    setAgain("reading");
    try {
      const review = toReview(await store.extract(notes!, meeting.meeting_date), profiles);
      const known = [...its, ...found].map((x) => normalise(x.source_context)).filter((s) => s.trim());
      const isNew = (source: string, title: string) => !known.includes(normalise(source)) && !similarOpenTask(title, its.map((t) => ({ ...t, status: "pending" as const })));
      setAgain({
        ...review,
        summary: meeting.summary || review.summary,
        drafts: review.drafts.filter((d) => isNew(d.source_context, d.title)),
        possible: review.possible.filter((t) => isNew(t.source_context, t.title)),
        items: review.items.filter((i) => isNew(i.source_context, "") && !found.some((x) => normalise(x.body) === normalise(i.body))),
      });
      window.scrollTo({ top: 0 });
    } catch (e) {
      setAgain(null);
      notify.failed(e);
    }
  };
  if (again && again !== "reading" && notes) return <AddMore meeting={meeting} notes={notes} review={again} onChange={(update) => setAgain((r) => (r && r !== "reading" ? { ...r, ...update(r) } : r))} onClose={() => setAgain(null)} />;

  const wide = notes !== null || isAdmin;
  return (
    <>
      <PageHeader title={meeting.title} note={[formatDate(meeting.meeting_date), present.length > 0 && present.join(", "), meeting.archived_at && "Archived"].filter(Boolean).join(". ")}>
        {meeting.archived_at && isAdmin && <Button onClick={() => archive(false)}>Take out of archive</Button>}
        <Button variant="secondary" onClick={() => void copyRecap()}>
          <ClipboardCopy size={16} /> Copy recap
        </Button>
        {isAdmin && isLive(store) && (
          <Button variant="secondary" onClick={() => setDialog("share")}>
            <Link2 size={16} /> Share a link
          </Button>
        )}
        {isAdmin && (
          <Button variant="secondary" onClick={() => setDialog("edit")}>
            <Pencil size={16} /> Edit
          </Button>
        )}
      </PageHeader>
      {meeting.summary && <p className="mb-8 max-w-3xl text-base whitespace-pre-wrap">{meeting.summary}</p>}
      <div className={cx("grid gap-10", wide && "lg:grid-cols-2")}>
        <div className="space-y-8 lg:order-last">
          <section>
            <SectionTitle count={its.length}>Tasks</SectionTitle>
            {its.length === 0 && <p className="py-4 text-muted">{isAdmin ? "This meeting ended without tasks." : "None of the tasks are yours."}</p>}
            <ul className="divide-y divide-line">
              {its.map((t) => (
                <li key={t.id} onMouseEnter={() => setSelected(t.id)} onFocus={() => setSelected(t.id)} className={cx("flex items-start gap-2 border-l-4 py-2 pl-2", notes && selected === t.id ? "border-l-marker" : "border-l-transparent")}>
                  <DoneButton task={t} />
                  <button onClick={() => setOpen(t.id)} className="min-w-0 flex-1 py-1.5 text-left">
                    <span className={cx("block font-medium", t.status === "completed" && "text-muted line-through")}>{t.title}</span>
                    <span className="flex flex-wrap gap-x-3 text-muted">
                      <span className={cx(!t.owner_id && "font-medium text-ink")}>{ownerOf(t)}</span>
                      <DueDate task={t} />
                      <TaskNotes task={t} />
                    </span>
                    {t.source_context && <span className={cx("mt-1 block font-serif text-base", notes && "lg:hidden")}>“{t.source_context}”</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {decisions.length > 0 && (
            <section>
              <SectionTitle count={decisions.length}>Decisions</SectionTitle>
              <ItemList items={decisions} onSelect={setSelected} />
            </section>
          )}
          {questions.length > 0 && (
            <section>
              <SectionTitle count={questions.length}>Questions</SectionTitle>
              <ItemList items={questions} onSelect={setSelected} />
            </section>
          )}
        </div>
        {wide && (
          <section>
            <SectionTitle>Notes</SectionTitle>
            <div className="py-4">
              {detail === null && <p className="text-muted">Loading the notes</p>}
              {detail && "error" in detail && <Alert>The notes could not be loaded. {detail.error}</Alert>}
              {notes === "" && <p className="text-muted">No notes were saved.</p>}
              {notes && (
                <SourceText
                  notes={notes}
                  sources={[...its.map((t) => ({ key: t.id, text: t.source_context, label: `Task: ${t.title}` })), ...found.map((i) => ({ key: i.id, text: i.source_context, label: `${i.kind === "decision" ? "Decision" : "Question"}: ${i.body}` }))]}
                  selected={selected}
                  onSelect={setSelected}
                />
              )}
              {notes && isAdmin && (
                <Button variant="secondary" className="no-print mt-4" disabled={again === "reading"} onClick={() => void readAgain()}>
                  {again === "reading" ? "Reading the notes again" : "Look for anything missed"}
                </Button>
              )}
            </div>
          </section>
        )}
      </div>
      {open && its.some((t) => t.id === open) && <TaskDialog task={its.find((t) => t.id === open)!} onClose={() => setOpen(null)} />}
      {dialog === "share" && isLive(store) && <ShareDialog store={store} meeting={meeting} onClose={() => setDialog(null)} />}
      {dialog === "edit" && detail && (
        <EditMeeting
          meeting={meeting}
          present={"people" in detail ? detail.people : null}
          taskCount={its.length}
          onArchive={() => {
            setDialog(null);
            archive(true);
          }}
          onClose={() => {
            setDialog(null);
            void load();
          }}
        />
      )}
    </>
  );
}

/** Adds what a second reading found to a meeting that is already saved. */
type AddMoreProps = { meeting: Meeting; notes: string; review: Review; onChange: (update: (r: Review) => Partial<Review>) => void; onClose: () => void };
function AddMore({ meeting, notes, review, onChange, onClose }: AddMoreProps) {
  const { store, act, refresh, profiles, tasks } = useApp();
  const notify = useNotify();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nothing = review.drafts.length === 0 && review.items.length === 0 && review.summary === meeting.summary;
  const save = async () => {
    setError(null);
    try {
      const input = approved(review, profiles, tasks);
      setBusy(true);
      const saved = await act(async () => {
        // The summary goes first: sending it twice does no harm, while adding the tasks twice would.
        if (review.summary.trim() !== meeting.summary) await store.updateMeeting(meeting.id, { summary: review.summary.trim() });
        if (input.tasks.length || input.items.length) await store.addToMeeting(meeting.id, input);
      });
      setBusy(false);
      // The reason may be a task that changed meanwhile, so the page has to show the latest.
      if (!saved) return void refresh();
      notify.done(countText(review) ? `Added ${countText(review)}` : "Meeting saved");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work. Try again.");
    }
  };
  return (
    <>
      <PageHeader title={`More from ${meeting.title}`} note="Only what is not in this meeting yet. Nothing is added until you approve it." />
      <ReviewTasks notes={notes} date={meeting.meeting_date} review={review} onChange={onChange} />
      <div className="sticky bottom-14 z-10 -mx-4 mt-8 space-y-2 border-t border-line bg-page px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Back to the meeting
          </Button>
          <Button disabled={busy || nothing} onClick={() => void save()}>
            {countText(review) ? `Add ${countText(review)}` : "Save"}
          </Button>
        </div>
      </div>
    </>
  );
}

type EditProps = { meeting: Meeting; /** Null when the list could not be loaded, so it is not overwritten. */ present: string[] | null; taskCount: number; onArchive: () => void; onClose: () => void };
function EditMeeting({ meeting, present, taskCount, onArchive, onClose }: EditProps) {
  const { store, act, href } = useApp();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [people, setPeople] = useState(present ?? []);
  const [access, setAccess] = useState(meeting.notes_access);
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = (name: string) => String(new FormData(e.currentTarget).get(name)).trim();
    const patch = { title: value("title"), meeting_date: value("date"), summary: value("summary"), notes_access: access, ...(present && { people }) };
    if (await act(() => store.updateMeeting(meeting.id, patch), "Meeting saved")) onClose();
  };
  const remove = async () => {
    if (await act(() => store.deleteMeeting(meeting.id), "Meeting deleted")) router.replace(href("/meetings"));
  };
  return (
    <Dialog title={deleting ? "Delete this meeting?" : "Edit meeting"} onClose={onClose}>
      {deleting ? (
        <>
          <p>
            “{meeting.title}”, its notes, decisions and questions{taskCount > 0 && `, and its ${taskCount} ${taskCount === 1 ? "task" : "tasks"}`} will be deleted for everyone. This cannot be undone. Archiving hides the meeting and keeps everything.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleting(false)}>
              Keep it
            </Button>
            {!meeting.archived_at && (
              <Button variant="secondary" onClick={onArchive}>
                Archive instead
              </Button>
            )}
            <Button variant="danger" onClick={() => void remove()}>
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
          <Field label="Summary">
            <textarea name="summary" rows={3} maxLength={LIMITS.summary} defaultValue={meeting.summary} className={`${fieldCls} w-full py-2`} />
          </Field>
          <PeoplePicker people={people} access={access} onPeople={setPeople} onAccess={setAccess} />
          <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
            <div className="flex gap-1">
              {!meeting.archived_at && (
                <Button variant="quiet" onClick={onArchive}>
                  Archive
                </Button>
              )}
              <Button variant="quiet-danger" onClick={() => setDeleting(true)}>
                Delete meeting
              </Button>
            </div>
            <Button type="submit">Save</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
