"use client";
import Link from "next/link";
import { byDeadline, dueGroup, finishedFigures, isOpen, isOverdue, weeklyTrend } from "@/lib/tasks";
import { useApp } from "./app-context";
import { MyWork } from "./my-work";
import { TaskList } from "./task-list";
import { TrendChart } from "./trend-chart";
import { buttonCls, cx, Empty, formatDate, PageHeader, SectionTitle } from "./ui";

export function Home() {
  const { isAdmin } = useApp();
  return isAdmin ? <Overview /> : <MyWork />;
}

function Overview() {
  const { tasks, meetings, profiles, requests, today, href } = useApp();
  if (meetings.length === 0 && tasks.length === 0)
    return (
      <>
        <PageHeader title="Overview" />
        <Empty title="Start with your first meeting">
          <p>Paste your notes and check the tasks we find. They will be followed up here.</p>
          <Link href={href("/meetings/new")} className={buttonCls("primary", "mt-4")}>
            Add meeting notes
          </Link>
        </Empty>
      </>
    );
  const open = tasks.filter(isOpen);
  const count = (test: (t: (typeof tasks)[number]) => boolean) => open.filter(test).length;
  const figures = [
    { label: "Open", value: open.length, query: "status=open" },
    { label: "Overdue", value: count((t) => isOverdue(t, today)), query: "due=overdue", danger: true },
    { label: "Due in 7 days", value: count((t) => ["today", "week"].includes(dueGroup(t, today))), query: "status=open&sort=deadline" },
    { label: "Blocked", value: count((t) => t.status === "blocked"), query: "status=blocked" },
    { label: "No owner", value: count((t) => !t.owner_id), query: "status=open&owner=none" },
    { label: "Completed", value: tasks.length - open.length, query: "status=completed" },
  ];
  const figure = finishedFigures(tasks);
  const workload = profiles
    .map((p) => ({ ...p, open: open.filter((t) => t.owner_id === p.id) }))
    .filter((p) => p.open.length > 0)
    .sort((a, b) => b.open.length - a.open.length);
  const attention = open.filter((t) => isOverdue(t, today) || t.status === "blocked" || !t.owner_id).sort(byDeadline);
  const next = open.filter((t) => !attention.includes(t) && t.deadline).sort(byDeadline);
  return (
    <>
      <PageHeader title="Overview" note={formatDate(today)}>
        <Link href={href("/agenda")} className={buttonCls("secondary")}>
          Prepare the next meeting
        </Link>
      </PageHeader>
      <ul className="mb-10 grid grid-cols-2 border-y border-line sm:grid-cols-3 lg:grid-cols-6">
        {figures.map((f) => (
          <li key={f.label}>
            <Link href={href(`/tasks?${f.query}`)} className="block px-3 py-4 hover:bg-line/40">
              <span className={cx("block text-[1.75rem] leading-none font-semibold", f.danger && f.value > 0 && "text-danger")}>{f.value}</span>
              <span className="mt-1 block text-muted">{f.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {requests.length > 0 && (
        <p className="mb-8 rounded-md border border-ink px-4 py-3">
          {requests.length === 1 ? "One request is" : `${requests.length} requests are`} waiting for your answer.{" "}
          <Link href={href("/updates")} className="font-medium underline underline-offset-4">
            Answer now
          </Link>
        </p>
      )}
      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-8">
          <section>
            <SectionTitle count={attention.length}>Needs attention</SectionTitle>
            {attention.length ? <TaskList tasks={attention.slice(0, 8)} showOwner /> : <p className="py-4 text-muted">Nothing is overdue or blocked, and every open task has an owner.</p>}
          </section>
          {next.length > 0 && (
            <section>
              <SectionTitle>Coming up</SectionTitle>
              <TaskList tasks={next.slice(0, 5)} showOwner />
            </section>
          )}
        </div>
        <div className="space-y-8">
          <section>
            <SectionTitle>Last 8 weeks</SectionTitle>
            <TrendChart weeks={weeklyTrend(tasks, today)} />
            <p className="mt-2 text-muted">
              {figure.dated > 0 && `${figure.onTime} of ${figure.dated} finished tasks with a deadline were on time. `}
              {figure.typicalDays !== null && `A task usually takes ${figure.typicalDays === 1 ? "1 day" : `${figure.typicalDays} days`}.`}
            </p>
          </section>
          {workload.length > 0 && (
            <section>
              <SectionTitle>Who has what</SectionTitle>
              <ul className="divide-y divide-line">
                {workload.map((p) => {
                  const late = p.open.filter((t) => isOverdue(t, today)).length;
                  return (
                    <li key={p.id}>
                      <Link href={href(`/tasks?status=open&owner=${p.id}`)} className="flex justify-between gap-4 py-2 hover:underline">
                        <span>{p.full_name}</span>
                        <span className="text-muted">
                          {p.open.length} open{late > 0 && <span className="text-danger">, {late} late</span>}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <section>
          <SectionTitle>Recent meetings</SectionTitle>
          <ul className="divide-y divide-line">
            {meetings.filter((m) => !m.archived_at).slice(0, 5).map((m) => {
              const its = tasks.filter((t) => t.meeting_id === m.id);
              return (
                <li key={m.id}>
                  <Link href={href(`/meetings/${m.id}`)} className="block py-3 hover:underline">
                    <span className="block font-medium">{m.title}</span>
                    <span className="text-muted">
                      {formatDate(m.meeting_date)}, {its.length ? `${its.filter((t) => !isOpen(t)).length} of ${its.length} done` : "no tasks"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          </section>
        </div>
      </div>
    </>
  );
}
