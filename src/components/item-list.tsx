"use client";
import Link from "next/link";
import { useState } from "react";
import { LIMITS, type MeetingItem } from "@/lib/types";
import { useApp } from "./app-context";
import { Button, Field, fieldCls, formatDate } from "./ui";

/** Decisions and questions. Admins can correct them and write down the answer to a question. */
export function ItemList({ items, showMeeting, onSelect }: { items: MeetingItem[]; showMeeting?: boolean; onSelect?: (id: string) => void }) {
  const { isAdmin, meetings, href } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => {
        const meeting = showMeeting && meetings.find((m) => m.id === i.meeting_id);
        if (editing === i.id) return <EditItem key={i.id} item={i} onClose={() => setEditing(null)} />;
        return (
          <li key={i.id} onMouseEnter={() => onSelect?.(i.id)} className="flex items-start justify-between gap-4 py-2.5">
            <div className="min-w-0">
              <p className="font-medium">{i.body}</p>
              {i.kind === "question" && <p className={i.answer ? "whitespace-pre-wrap" : "text-muted"}>{i.answer || "Not answered yet"}</p>}
              {meeting && (
                <Link href={href(`/meetings/${meeting.id}`)} className="text-muted hover:underline">
                  {meeting.title}, {formatDate(meeting.meeting_date)}
                </Link>
              )}
            </div>
            {isAdmin && (
              <button aria-label={`${i.kind === "question" && !i.answer ? "Answer" : "Edit"}: ${i.body}`} onClick={() => setEditing(i.id)} className="no-print min-h-11 shrink-0 text-muted underline underline-offset-4 hover:text-ink md:min-h-0">
                {i.kind === "question" && !i.answer ? "Answer" : "Edit"}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function EditItem({ item, onClose }: { item: MeetingItem; onClose: () => void }) {
  const { store, act } = useApp();
  const question = item.kind === "question";
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const patch = { body: String(form.get("body")).trim(), ...(question && { answer: String(form.get("answer")).trim() }) };
    if (await act(() => store.updateItem(item.id, patch), "Saved")) onClose();
  };
  return (
    <li className="py-3">
      <form onSubmit={save} className="space-y-3">
        <Field label={question ? "Question" : "Decision"}>
          <input name="body" required pattern=".*\S.*" maxLength={LIMITS.item} defaultValue={item.body} className={`${fieldCls} w-full`} />
        </Field>
        {question && (
          <Field label="Answer">
            <textarea name="answer" autoFocus rows={2} maxLength={1000} defaultValue={item.answer} className={`${fieldCls} w-full py-2`} />
          </Field>
        )}
        <div className="flex gap-2">
          <Button type="submit">Save</Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="quiet" className="ml-auto text-danger" onClick={() => void act(() => store.deleteItem(item.id), `${question ? "Question" : "Decision"} deleted`)}>
            Delete
          </Button>
        </div>
      </form>
    </li>
  );
}
