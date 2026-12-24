"use client";
import { useCallback, useEffect, useState } from "react";
import { type LiveStore } from "@/lib/live-store";
import type { Meeting, ShareLink } from "@/lib/types";
import { LinkBox } from "./link-box";
import { Button, Dialog, Field, fieldCls, formatDate, useNotify } from "./ui";

/** Read-only links for people outside the workspace. */
export function ShareDialog({ store, meeting, onClose }: { store: LiveStore; meeting: Meeting; onClose: () => void }) {
  const notify = useNotify();
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const load = useCallback(() => store.shareLinks(meeting.id).then(setLinks, notify.failed), [store, meeting.id, notify]);
  useEffect(() => void load(), [load]);
  const create = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      const token = await store.createShareLink(meeting.id, form.has("notes"), Number(form.get("days")));
      setCreated(`${window.location.origin}/recap#${token}`);
      await load();
    } catch (error) {
      notify.failed(error);
    }
  };
  return (
    <Dialog title="Share a recap" onClose={onClose}>
      <p className="mb-4">Anyone with the link can read the summary, decisions, questions and tasks with their owners, without an account. They cannot change anything.</p>
      {created ? (
        <LinkBox link={created} note="You can stop it at any time below." email={{ subject: `Recap: ${meeting.title}`, body: `Here is the recap of ${meeting.title}, ${formatDate(meeting.meeting_date)}.` }} />
      ) : (
        <form onSubmit={create} className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field label="Works for">
              <select name="days" defaultValue="7" className={fieldCls}>
                {[1, 7, 30, 90].map((d) => (
                  <option key={d} value={d}>
                    {d === 1 ? "1 day" : `${d} days`}
                  </option>
                ))}
              </select>
            </Field>
            <Button type="submit">Create link</Button>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="notes" className="size-4 accent-ink" /> Include the full notes
          </label>
        </form>
      )}
      {links && links.length > 0 && (
        <section className="mt-5 border-t border-line pt-4">
          <h3 className="font-semibold">Links that work now</h3>
          <ul className="divide-y divide-line">
            {links.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-4 py-2">
                <span>
                  Until {formatDate(l.expires_at)}
                  {l.include_notes && ", with notes"}
                </span>
                <Button
                  variant="secondary"
                  aria-label={`Stop the link that works until ${formatDate(l.expires_at)}`}
                  onClick={() => {
                    setCreated(null);
                    void store.cancelShareLink(l.id).then(load, notify.failed);
                  }}
                >
                  Stop
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Dialog>
  );
}
