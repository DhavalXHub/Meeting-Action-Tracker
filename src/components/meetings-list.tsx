"use client";
import Link from "next/link";
import { useState } from "react";
import { isOpen } from "@/lib/tasks";
import { useApp } from "./app-context";
import { Button, buttonCls, Empty, fieldCls, formatDate, PageHeader } from "./ui";

const PAGE = 100;

export function MeetingsList() {
  const { meetings, tasks, isAdmin, href } = useApp();
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const hidden = meetings.filter((m) => m.archived_at).length;
  const shown = meetings.filter((m) => Boolean(m.archived_at) === archived && m.title.toLowerCase().includes(q.trim().toLowerCase()));
  const counts = new Map<string, { all: number; open: number }>();
  for (const t of tasks) {
    if (!t.meeting_id) continue;
    const c = counts.get(t.meeting_id) ?? { all: 0, open: 0 };
    counts.set(t.meeting_id, { all: c.all + 1, open: c.open + Number(isOpen(t)) });
  }
  return (
    <div className="max-w-3xl">
      <PageHeader title={archived ? "Archived meetings" : "Meetings"} note={isAdmin ? undefined : "Meetings you were in, or that gave you a task"}>
        {meetings.length > 5 && <input type="search" aria-label="Search meetings" placeholder="Search titles" value={q} onChange={(e) => setQ(e.target.value)} className={fieldCls} />}
        {(hidden > 0 || archived) && (
          <Button variant="secondary" onClick={() => setArchived(!archived)}>
            {archived ? "Back to meetings" : `Archived (${hidden})`}
          </Button>
        )}
      </PageHeader>
      {shown.length === 0 ? (
        <Empty title={meetings.length ? "No meeting to show" : "No meetings yet"}>
          {isAdmin && !meetings.length && (
            <Link href={href("/meetings/new")} className={buttonCls("primary", "mt-4")}>
              Add meeting notes
            </Link>
          )}
        </Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {shown.slice(0, limit).map((m) => {
            const { all, open } = counts.get(m.id) ?? { all: 0, open: 0 };
            return (
              <li key={m.id}>
                <Link href={href(`/meetings/${m.id}`)} className="grid gap-x-6 py-3 hover:bg-line/40 sm:grid-cols-[9rem_1fr_auto] sm:px-2">
                  <span className="text-muted">{formatDate(m.meeting_date)}</span>
                  <span className="font-medium">{m.title}</span>
                  <span className="text-muted">{all === 0 ? "No tasks" : open === 0 ? `All ${all} done` : `${open} of ${all} open`}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {shown.length > limit && (
        <Button variant="secondary" className="mt-4" onClick={() => setLimit(limit + PAGE)}>
          Show {Math.min(PAGE, shown.length - limit)} more
        </Button>
      )}
    </div>
  );
}
