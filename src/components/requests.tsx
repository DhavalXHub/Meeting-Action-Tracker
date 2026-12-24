"use client";
import type { TaskRequest } from "@/lib/types";
import { useApp } from "./app-context";
import { Button, formatDate } from "./ui";

/** Requests for a new date or a new owner, which an admin answers. */
export function RequestList({ requests }: { requests: TaskRequest[] }) {
  const { tasks, profiles, store, act } = useApp();
  return (
    <ul className="divide-y divide-line">
      {requests.map((r) => {
        const task = tasks.find((t) => t.id === r.task_id);
        if (!task) return null;
        const who = profiles.find((p) => p.id === r.requested_by)?.full_name ?? "Someone";
        const approve = r.kind === "new_date" ? "Move the date" : "Take it back";
        const answer = (approve: boolean) => void act(() => store.answerRequest(r.id, approve), approve ? "Request approved" : "Request declined");
        return (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-64">
              <p className="font-medium">{task.title}</p>
              <p>
                {r.kind === "new_date" ? `${who} asks to move it from ${task.deadline ? formatDate(task.deadline) : "no date"} to ${formatDate(r.new_deadline!)}` : `${who} says this is not theirs`}
              </p>
              <p className="text-muted">“{r.reason}”</p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" aria-label={`Decline: ${task.title}`} onClick={() => answer(false)}>
                Decline
              </Button>
              <Button aria-label={`${approve}: ${task.title}`} onClick={() => answer(true)}>
                {approve}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
