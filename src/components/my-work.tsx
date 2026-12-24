"use client";
import { CalendarPlus } from "lucide-react";
import { tasksToIcs } from "@/lib/export";
import { DUE_LABEL, groupByDue, isOpen } from "@/lib/tasks";
import { useApp } from "./app-context";
import { TaskList } from "./task-list";
import { Button, download, Empty, PageHeader, SectionTitle } from "./ui";

export function MyWork() {
  const { tasks, me, today, meetingOf } = useApp();
  const mine = tasks.filter((t) => t.owner_id === me.id);
  const open = mine.filter(isOpen);
  const dated = open.filter((t) => t.deadline);
  return (
    <div className="max-w-3xl">
      <PageHeader title="My work" note={open.length === 0 ? "Nothing open" : `${open.length} open`}>
        {dated.length > 0 && (
          <Button variant="secondary" onClick={() => download("my-deadlines.ics", "text/calendar", tasksToIcs(dated, meetingOf))}>
            <CalendarPlus size={16} /> Add deadlines to calendar
          </Button>
        )}
      </PageHeader>
      {mine.length === 0 ? (
        <Empty title="Nothing is assigned to you">Tasks appear here when someone assigns them to you after a meeting.</Empty>
      ) : (
        <div className="space-y-8">
          {groupByDue(mine, today).map(([group, list]) =>
            group === "done" ? (
              <details key={group}>
                <summary className="py-2 font-semibold">
                  {DUE_LABEL.done} <span className="font-normal text-muted">{list.length}</span>
                </summary>
                <TaskList tasks={list} />
              </details>
            ) : (
              <section key={group}>
                <SectionTitle count={list.length} danger={group === "overdue"}>
                  {DUE_LABEL[group]}
                </SectionTitle>
                <TaskList tasks={list} />
              </section>
            ),
          )}
        </div>
      )}
    </div>
  );
}
