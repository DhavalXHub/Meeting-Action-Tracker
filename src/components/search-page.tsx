"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import type { SearchResult, Task } from "@/lib/types";
import { useApp } from "./app-context";
import { TaskDialog } from "./task-dialog";
import { Alert, Button, Empty, fieldCls, formatDate, PageHeader, SectionTitle } from "./ui";

const KINDS: [SearchResult["kind"], string][] = [
  ["task", "Tasks"],
  ["decision", "Decisions"],
  ["question", "Questions"],
  ["meeting", "Meetings"],
];

/** Matches arrive between two control characters. They are shown as text, never as HTML. */
function Excerpt({ text }: { text: string }) {
  return text.split(/[\u0002\u0003]/).map((part, i) => (i % 2 ? <mark key={i} className="bg-marker-soft text-inherit">{part}</mark> : <Fragment key={i}>{part}</Fragment>));
}

export function SearchPage() {
  const { store, tasks, href } = useApp();
  const q = useSearchParams().get("q") ?? "";
  const [answer, setAnswer] = useState<{ q: string; found: SearchResult[] } | { q: string; error: string } | null>(null);
  const [open, setOpen] = useState<Task | null>(null);
  useEffect(() => {
    if (!q) return;
    let current = true;
    store.search(q).then(
      (found) => current && setAnswer({ q, found }),
      (e: Error) => current && setAnswer({ q, error: e.message }),
    );
    return () => {
      current = false;
    };
  }, [store, q]);
  const ready = answer?.q === q ? answer : null;
  const linkCls = "block w-full py-3 text-left hover:bg-line/40";

  return (
    <div className="max-w-3xl">
      <PageHeader title="Search" />
      <form
        role="search"
        className="mb-8 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get("q")).trim();
          window.history.replaceState(null, "", value ? `?${new URLSearchParams({ q: value })}` : window.location.pathname);
        }}
      >
        <input key={q} name="q" type="search" defaultValue={q} aria-label="Search everything" placeholder="Tasks, decisions, questions, meetings and notes" maxLength={200} className={`${fieldCls} min-w-0 flex-1`} />
        <Button type="submit">Search</Button>
      </form>
      {ready && "error" in ready && <Alert>{ready.error}</Alert>}
      {q && !ready && (
        <p role="status" className="text-muted">
          Searching
        </p>
      )}
      {ready && "found" in ready && ready.found.length === 0 && <Empty title={`Nothing found for “${q}”`}>Try fewer or shorter words. The search looks only at what you are allowed to see.</Empty>}
      <div className="space-y-8">
        {ready &&
          "found" in ready &&
          KINDS.map(([kind, title]) => {
            const list = ready.found.filter((r) => r.kind === kind);
            if (list.length === 0) return null;
            return (
              <section key={kind}>
                <SectionTitle count={list.length}>{title}</SectionTitle>
                <ul className="divide-y divide-line">
                  {list.map((r) => {
                    const body = (
                      <>
                        <span className="flex justify-between gap-4">
                          <span className="font-medium">{r.title}</span>
                          <span className="shrink-0 text-muted">{formatDate(r.happened_on)}</span>
                        </span>
                        {r.excerpt && (
                          <span className="mt-0.5 block font-serif text-base">
                            <Excerpt text={r.excerpt} />
                          </span>
                        )}
                      </>
                    );
                    const task = kind === "task" ? tasks.find((t) => t.id === r.id) : null;
                    return (
                      <li key={r.id}>
                        {task ? (
                          <button className={linkCls} onClick={() => setOpen(task)}>
                            {body}
                          </button>
                        ) : (
                          <Link className={linkCls} href={href(`/meetings/${r.meeting_id}`)}>
                            {body}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
      </div>
      {open && <TaskDialog task={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
