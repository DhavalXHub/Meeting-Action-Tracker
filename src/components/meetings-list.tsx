"use client";
import Link from "next/link";
import { useState } from "react";
import { isOpen } from "@/lib/tasks";
import { useApp } from "./app-context";
import { buttonCls, Empty, fieldCls, formatDate, PageHeader } from "./ui";

export function MeetingsList() {
  const { meetings, tasks, isAdmin, href } = useApp();
  const [q, setQ] = useState("");
  const shown = meetings.filter((m) => m.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="max-w-3xl">
      <PageHeader title="Meetings" note={isAdmin ? undefined : "Meetings that gave you a task"}>
        {meetings.length > 5 && <input type="search" aria-label="Search meetings" placeholder="Search meetings" value={q} onChange={(e) => setQ(e.target.value)} className={fieldCls} />}
      </PageHeader>
      {shown.length === 0 ? (
        <Empty title={meetings.length ? "No meeting has that title" : "No meetings yet"}>
          {isAdmin && !meetings.length && (
            <Link href={href("/meetings/new")} className={buttonCls("primary", "mt-4")}>
              Add meeting notes
            </Link>
          )}
        </Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {shown.map((m) => {
            const its = tasks.filter((t) => t.meeting_id === m.id);
            const open = its.filter(isOpen).length;
            return (
              <li key={m.id}>
                <Link href={href(`/meetings/${m.id}`)} className="grid gap-x-6 py-3 hover:bg-line/40 sm:grid-cols-[9rem_1fr_auto] sm:px-2">
                  <span className="text-muted">{formatDate(m.meeting_date)}</span>
                  <span className="font-medium">{m.title}</span>
                  <span className="text-muted">{its.length === 0 ? "No tasks" : open === 0 ? `All ${its.length} done` : `${open} of ${its.length} open`}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
