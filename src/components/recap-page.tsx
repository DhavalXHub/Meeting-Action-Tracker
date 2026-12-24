"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { readRecap, supabaseReady } from "@/lib/live-store";
import { STATUS_LABEL, type SharedRecap } from "@/lib/types";
import { Brand } from "./shell";
import { buttonCls, formatDate, SectionTitle } from "./ui";

/** A read-only recap for people without an account. */
export function RecapPage() {
  const [recap, setRecap] = useState<SharedRecap | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // The secret sits after "#", which browsers never send to a server.
    const token = window.location.hash.slice(1);
    if (token && supabaseReady) readRecap(token).then(setRecap, (e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    else setError("This link is not complete.");
  }, []);

  if (error)
    return (
      <main className="mx-auto max-w-md px-4 py-24">
        <h1 className="text-xl font-semibold">This recap cannot be opened</h1>
        <p className="mt-2 text-muted">{error} Ask the person who sent it for a new one.</p>
        <Link href="/" className={buttonCls("secondary", "mt-6")}>
          What is Meeting Action Tracker?
        </Link>
      </main>
    );
  if (!recap)
    return (
      <p role="status" className="px-4 py-24 text-center text-muted">
        Opening the recap
      </p>
    );
  const of = (kind: "decision" | "question") => recap.items.filter((i) => i.kind === kind);
  return (
    <main className="mx-auto max-w-2xl space-y-8 px-4 py-12">
      <header>
        <h1 className="text-2xl font-semibold text-balance">{recap.title}</h1>
        <p className="mt-1 text-muted">{formatDate(recap.meeting_date)}</p>
        {recap.summary && <p className="mt-4 text-base">{recap.summary}</p>}
      </header>
      {of("decision").length > 0 && (
        <section>
          <SectionTitle>Decisions</SectionTitle>
          <ul className="divide-y divide-line">
            {of("decision").map((d) => (
              <li key={d.id} className="py-2.5">
                {d.body}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <SectionTitle count={recap.tasks.length}>Tasks</SectionTitle>
        {recap.tasks.length === 0 && <p className="py-3 text-muted">This meeting ended without tasks.</p>}
        <ul className="divide-y divide-line">
          {recap.tasks.map((t) => (
            <li key={t.id} className="py-2.5">
              <p className="font-medium">{t.title}</p>
              <p className="text-muted">
                {t.owner ?? "Unassigned"}, {t.deadline ? `due ${formatDate(t.deadline)}` : "no deadline"}, {STATUS_LABEL[t.status].toLowerCase()}
              </p>
            </li>
          ))}
        </ul>
      </section>
      {of("question").length > 0 && (
        <section>
          <SectionTitle>Questions</SectionTitle>
          <ul className="divide-y divide-line">
            {of("question").map((q) => (
              <li key={q.id} className="py-2.5">
                {q.body}
                <p className="text-muted">{q.answer || "Not answered yet"}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {recap.notes && (
        <section>
          <SectionTitle>Notes</SectionTitle>
          <p className="py-3 font-serif text-base leading-relaxed whitespace-pre-wrap">{recap.notes}</p>
        </section>
      )}
      <footer className="border-t border-line pt-4 text-xs text-muted">
        Shared from <Brand />. This link works until {formatDate(recap.expires_at)}.
      </footer>
    </main>
  );
}
