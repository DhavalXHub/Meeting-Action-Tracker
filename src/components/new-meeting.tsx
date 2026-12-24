"use client";
import { FileUp } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SAMPLE_NOTES, SAMPLE_TITLE } from "@/lib/demo/sample";
import { isLive } from "@/lib/live-store";
import { ACCEPTED_FILES, readNotesFile } from "@/lib/read-file";
import { todayIso } from "@/lib/tasks";
import { LIMITS } from "@/lib/types";
import { useApp } from "./app-context";
import { AudioInput } from "./audio-input";
import { PeoplePicker } from "./people-picker";
import { approved, countText, toReview } from "./review";
import { ReviewTasks } from "./review-tasks";
import { Alert, Button, Empty, Field, fieldCls, PageHeader, useNotify } from "./ui";
import { useWork } from "./use-work";

export function NewMeeting() {
  const { isAdmin } = useApp();
  return isAdmin ? <MeetingForm /> : <Empty title="Only admins can add meetings">Ask an admin of this workspace to add the notes, or to change your role.</Empty>;
}

function MeetingForm() {
  const { store, profiles, tasks, refresh, href, audio } = useApp();
  const router = useRouter();
  const notify = useNotify();
  const { work, change, clear, stored } = useWork();
  const suggested = useSearchParams().get("title");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const loaded = work !== null;
  useEffect(() => {
    if (loaded && suggested) change((w) => (w.title ? {} : { title: suggested.slice(0, LIMITS.meetingTitle) }));
  }, [loaded, suggested, change]);

  if (!work)
    return (
      <p role="status" className="py-16 text-muted">
        Looking for unfinished work
      </p>
    );
  const { title, date, notes, review, people, notesAccess } = work;

  const attempt = async (label: string, run: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work. Try again.");
    }
    setBusy(null);
  };
  const openFile = (file: File) =>
    attempt("Reading the file", async () => {
      const text = await readNotesFile(file);
      change({ notes: text, title: title || file.name.replace(/\.\w+$/, "").slice(0, LIMITS.meetingTitle) });
    });
  const extract = () =>
    attempt("Finding tasks", async () => {
      // The team is loaded again too, so that someone who has just joined is recognised.
      const [found, latest] = await Promise.all([store.extract(notes, date), refresh()]);
      change({ review: toReview(found, latest?.profiles ?? profiles) });
      window.scrollTo({ top: 0 });
    });
  const save = () =>
    attempt("Saving", async () => {
      if (!title.trim()) throw new Error("Give the meeting a title first.");
      if (!review) return;
      const meeting = {
        id: work.id, title: title.trim(), meeting_date: date, original_notes: notes, summary: review.summary.trim(), notes_access: notesAccess, extracted_by: review.extracted_by,
        people: people.filter((id) => profiles.some((p) => p.id === id)), ...approved(review, profiles, tasks),
      };
      try {
        await store.saveMeeting(meeting);
      } catch (e) {
        // The reason may be a task that changed meanwhile, so the page has to show the latest.
        await refresh();
        throw e;
      }
      await clear();
      await refresh();
      router.push(href(`/meetings/${work.id}`));
      notify.done(countText(review) ? `Saved ${countText(review)}` : "Meeting saved without tasks");
    });

  const tooLong = notes.length > LIMITS.notes;
  const details = (
    <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
      <Field label="Meeting title">
        <input value={title} maxLength={LIMITS.meetingTitle} onChange={(e) => change({ title: e.target.value })} className={`${fieldCls} w-full`} />
      </Field>
      <Field label="Meeting date" hint={review ? undefined : "“Friday” is counted from this day"}>
        <input type="date" required value={date} disabled={review !== null} onChange={(e) => change({ date: e.target.value || todayIso() })} className={`${fieldCls} w-full`} />
      </Field>
    </div>
  );
  const status = stored === "saved" ? "Draft saved" : stored === "failed" ? "The draft is only in this tab for now. Check your connection." : null;

  if (review)
    return (
      <>
        <PageHeader title="Check what we found" note="Nothing is saved to the team until you approve it." />
        <div className="mb-8 space-y-4">
          {details}
          <PeoplePicker people={people} access={notesAccess} onPeople={(next) => change({ people: next })} onAccess={(next) => change({ notesAccess: next })} />
        </div>
        <ReviewTasks notes={notes} date={date} review={review} onChange={(update) => change((w) => (w.review ? { review: { ...w.review, ...update(w.review) } } : {}))} />
        {/* Stays in view, so the button and any error are never far from what is being checked. */}
        <div className="sticky bottom-14 z-10 -mx-4 mt-8 space-y-2 border-t border-line bg-page px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <p role="status" className="mr-auto text-xs text-muted">
              {status}
            </p>
            <Button variant="secondary" disabled={busy !== null} onClick={() => change({ review: null })}>
              Back to notes
            </Button>
            <Button disabled={busy !== null} onClick={save}>
              {busy ?? (countText(review) ? `Approve ${countText(review)}` : "Save without tasks")}
            </Button>
          </div>
        </div>
      </>
    );

  return (
    <div className="max-w-3xl">
      <PageHeader title="New meeting" note="Add your notes. Next, you check the tasks we find.">
        {(notes || title) && (
          <Button variant="quiet" onClick={() => { const before = work; void clear(); notify.done("Draft thrown away", { label: "Undo", run: () => change(before) }); }}>
            Start over
          </Button>
        )}
      </PageHeader>
      <div className="space-y-5">
        {details}
        <Field
          label="Notes or transcript"
          hint={
            <span className={tooLong ? "text-danger" : undefined}>
              {notes.length.toLocaleString()} of {LIMITS.notes.toLocaleString()} characters{tooLong && ". Shorten the notes or split them into two meetings."}
              {status && `. ${status}`}
            </span>
          }
        >
          <textarea
            value={notes}
            rows={14}
            onChange={(e) => change({ notes: e.target.value })}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const file = e.dataTransfer.files[0];
              if (!file) return;
              e.preventDefault();
              void openFile(file);
            }}
            className={`${fieldCls} w-full font-serif leading-relaxed md:text-base`}
          />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy !== null || tooLong || !notes.trim()} onClick={extract}>
            {busy ?? "Find tasks"}
          </Button>
          <Button variant="secondary" disabled={busy !== null} onClick={() => fileInput.current?.click()}>
            <FileUp size={16} /> Open a file
          </Button>
          <input
            ref={fileInput}
            type="file"
            aria-label="Notes file"
            accept={ACCEPTED_FILES}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void openFile(file);
            }}
          />
          {audio && isLive(store) && <AudioInput transcribe={store.transcribe} disabled={busy !== null} onText={(text) => change((w) => ({ notes: [w.notes.trim(), text].filter(Boolean).join("\n") }))} />}
          {!notes && (
            <Button variant="quiet" onClick={() => change({ notes: SAMPLE_NOTES, title: title || SAMPLE_TITLE })}>
              Use sample notes
            </Button>
          )}
        </div>
        <p className="text-xs text-muted">
          Text, Word, PDF, and .vtt or .srt transcripts, up to 5 MB. {store.mode === "live" && `Google Gemini${audio ? ", or Groq when Gemini is busy," : ""} reads the text on a free tier, so leave out anything confidential. `}
          <Link href="/privacy" className="underline underline-offset-4">
            How your data is used
          </Link>
        </p>
      </div>
    </div>
  );
}
