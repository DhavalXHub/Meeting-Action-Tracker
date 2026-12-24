"use client";
import { ClipboardCopy, Printer } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { buildAgenda, daysBetween, seriesKey } from "@/lib/tasks";
import type { Task } from "@/lib/types";
import { useApp } from "./app-context";
import { ItemList } from "./item-list";
import { TaskList } from "./task-list";
import { Button, buttonCls, Empty, Field, fieldCls, formatDate, PageHeader, SectionTitle, useNotify } from "./ui";

export function AgendaPage() {
  const { meetings, tasks, items, profiles, today, href, ownerOf } = useApp();
  const notify = useNotify();
  const params = useSearchParams();
  const series = [...new Map(meetings.map((m) => [seriesKey(m.title), m.title])).entries()];
  const scope = { series: params.get("series") ?? "", person: params.get("person") ?? "" };
  const agenda = buildAgenda({ meetings, tasks, items }, scope, today);
  const raisedOn = new Map(meetings.map((m) => [m.id, m.meeting_date]));
  const age = (t: Task) => {
    const days = daysBetween((t.meeting_id && raisedOn.get(t.meeting_id)) || t.created_at.slice(0, 10), today);
    const open = days < 1 ? null : `Open for ${days} ${days === 1 ? "day" : "days"}`;
    const moved = t.date_changes ? `Date moved ${t.date_changes === 1 ? "once" : `${t.date_changes} times`}` : null;
    return [open, moved].filter(Boolean).join(". ") || null;
  };
  const sections: { title: string; tasks: Task[]; danger?: boolean; note?: (t: Task) => string | null }[] = [
    { title: "Overdue", tasks: agenda.overdue, danger: true, note: age },
    { title: "Blocked", tasks: agenda.blocked, note: age },
    { title: "Needs an owner or a date", tasks: agenda.unclear, note: age },
    { title: "In hand", tasks: agenda.open, note: age },
    { title: agenda.lastMeeting ? `Finished since ${formatDate(agenda.lastMeeting)}` : "Finished", tasks: agenda.finished },
  ].filter((s) => s.tasks.length > 0);

  const empty = sections.length === 0 && agenda.questions.length === 0;
  const title = series.find(([key]) => key === scope.series)?.[1] ?? "";
  const set = (key: "series" | "person", value: string) => {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  };
  const asText = () =>
    [`Agenda${title ? `: ${title}` : ""}`, ...sections.map((s) => `${s.title}\n${s.tasks.map((t) => `- ${t.title} (${ownerOf(t)}${t.status === "blocked" ? `, blocked: ${t.blocked_reason}` : ""}${t.deadline ? `, due ${formatDate(t.deadline)}` : ""})`).join("\n")}`), ...(agenda.questions.length ? [`Open questions\n${agenda.questions.map((q) => `- ${q.body}`).join("\n")}`] : [])].join("\n\n");

  return (
    <div className="max-w-3xl">
      <PageHeader title={title ? `Next agenda: ${title}` : "Next agenda"} note="Built from what is still open. Tick items off as you go through them.">
        {!empty && (
          <>
            <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(asText()).then(() => notify.done("Agenda copied"), notify.failed)}>
              <ClipboardCopy size={16} /> Copy
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer size={16} /> Print
            </Button>
          </>
        )}
        <Link href={href(`/meetings/new${title ? `?title=${encodeURIComponent(title)}` : ""}`)} className={buttonCls("primary")}>
          Take notes
        </Link>
      </PageHeader>
      <div className="no-print mb-8 grid gap-3 sm:grid-cols-2">
        <Field label="Meeting">
          <select className={`${fieldCls} w-full`} value={scope.series} onChange={(e) => set("series", e.target.value)}>
            <option value="">All meetings</option>
            {series.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Person">
          <select className={`${fieldCls} w-full`} value={scope.person} onChange={(e) => set("person", e.target.value)}>
            <option value="">Everyone</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {empty ? (
        <Empty title="Nothing to carry over">No task or question is open here, so the next meeting can start fresh.</Empty>
      ) : (
        <div className="space-y-8">
          {sections.map((s) => (
            <section key={s.title}>
              <SectionTitle count={s.tasks.length} danger={s.danger}>
                {s.title}
              </SectionTitle>
              <TaskList tasks={s.tasks} showOwner note={s.note} />
            </section>
          ))}
          {agenda.questions.length > 0 && (
            <section>
              <SectionTitle count={agenda.questions.length}>Open questions</SectionTitle>
              <ItemList items={agenda.questions} showMeeting />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
