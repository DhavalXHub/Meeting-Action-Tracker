"use client";
import { FileUp } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SAMPLE_NOTES, SAMPLE_TITLE } from "@/lib/demo/sample";
import { ACCEPTED_FILES, readNotesFile } from "@/lib/read-file";
import type { Engine } from "@/lib/store";
import { todayIso } from "@/lib/tasks";
import { LIMITS, type ExtractedTask } from "@/lib/types";
import { useApp } from "./app-context";
import { type Draft, needsAttention, ReviewTasks, toDraft } from "./review-tasks";
import { Alert, Button, Field, fieldCls, PageHeader, useNotify } from "./ui";

type Work = {
  title: string;
  date: string;
  notes: string;
  /** Null until tasks have been extracted. */
  review: { drafts: Draft[]; possible: ExtractedTask[]; engine: Engine; warning?: string } | null;
};

/** Keeps unfinished work for this browser tab, so a refresh loses nothing and closing the tab clears it. */
function useWork(key: string, firstTitle: string) {
  const [work, setWork] = useState<Work>(() => {
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) return JSON.parse(saved);
    } catch {
      // Unreadable drafts are ignored and replaced.
    }
    return { title: firstTitle, date: todayIso(), notes: "", review: null };
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(work));
    } catch {
      // Storage can be full or switched off. The work on screen is unaffected.
    }
  }, [key, work]);
  return [work, setWork] as const;
}

export function NewMeeting() {
  const { store, me, isAdmin, profiles, refresh, href } = useApp();
  const router = useRouter();
  const notify = useNotify();
  const key = `mat-new-meeting-${store.mode}-${me.id}`;
  const [work, setWork] = useWork(key, useSearchParams().get("title") ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { title, date, notes, review } = work;
  const change = (patch: Partial<Work>) => setWork((w) => ({ ...w, ...patch }));

  if (!isAdmin) return <Alert>Only admins can add meetings.</Alert>;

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
      const { tasks, ...rest } = await store.extract(notes, date);
      const drafts = tasks.map((t) => toDraft(t, profiles));
      change({ review: { ...rest, drafts: [...drafts.filter(needsAttention), ...drafts.filter((d) => !needsAttention(d))] } });
      window.scrollTo({ top: 0 });
    });
  const save = () =>
    attempt("Saving", async () => {
      if (!title.trim()) throw new Error("Give the meeting a title first.");
      const drafts = review?.drafts ?? [];
      if (drafts.some((d) => !d.title.trim())) throw new Error("Every task needs a title.");
      if (drafts.some((d) => d.unconfirmed)) throw new Error("Confirm or remove the tasks whose source is not in the notes.");
      const id = await store.createMeeting({
        title: title.trim(),
        meeting_date: date,
        original_notes: notes,
        tasks: drafts.map((d) => ({
          title: d.title.trim(),
          description: d.description.trim(),
          owner_id: d.owner_id,
          owner_name: d.owner_id ? null : d.said_owner,
          deadline: d.deadline,
          priority: d.priority,
          source_context: d.source_context,
        })),
      });
      sessionStorage.removeItem(key);
      await refresh();
      router.push(href(`/meetings/${id}`));
      notify.done(drafts.length ? `Saved ${drafts.length} ${drafts.length === 1 ? "task" : "tasks"}` : "Meeting saved without tasks");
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

  if (review) {
    const actions = (
      <>
        <Button variant="secondary" disabled={busy !== null} onClick={() => change({ review: null })}>
          Back to notes
        </Button>
        <Button disabled={busy !== null} onClick={save}>
          {busy ?? (review.drafts.length ? `Approve ${review.drafts.length} ${review.drafts.length === 1 ? "task" : "tasks"}` : "Save without tasks")}
        </Button>
      </>
    );
    return (
      <>
        <PageHeader title="Check the tasks" note="Nothing is saved until you approve it." />
        <div className="mb-8">{details}</div>
        <ReviewTasks notes={notes} date={date} review={review} onChange={(update) => setWork((w) => (w.review ? { ...w, review: { ...w.review, ...update(w.review) } } : w))} />
        {/* Stays in view, so the button and any error are never far from the task being checked. */}
        <div className="sticky bottom-14 z-10 -mx-4 mt-8 space-y-2 border-t border-line bg-page px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
          {error && <Alert>{error}</Alert>}
          <div className="flex justify-end gap-2">{actions}</div>
        </div>
      </>
    );
  }

  return (
    <div className="max-w-3xl">
      <PageHeader title="New meeting" note="Add your notes. Next, you check the tasks we find." />
      <div className="space-y-5">
        {details}
        <Field
          label="Notes or transcript"
          hint={
            <span className={tooLong ? "text-danger" : undefined}>
              {notes.length.toLocaleString()} of {LIMITS.notes.toLocaleString()} characters{tooLong && ". Shorten the notes or split them into two meetings."}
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
          {!notes && (
            <Button variant="quiet" onClick={() => change({ notes: SAMPLE_NOTES, title: title || SAMPLE_TITLE })}>
              Use sample notes
            </Button>
          )}
        </div>
        <p className="text-xs text-muted">
          Text, Word, PDF, and .vtt or .srt transcripts, up to 5 MB. {store.mode === "live" && "Google Gemini reads the text on its free tier, so leave out anything confidential. "}
          <Link href="/privacy" className="underline underline-offset-4">
            How your data is used
          </Link>
        </p>
      </div>
    </div>
  );
}
