"use client";
import { useEffect, useRef } from "react";
import { locateSource } from "@/lib/checks";
import { cx } from "./ui";

export type Source = { key: string; text: string; label: string };

/** Notes with each task's source sentence marked. Choosing a sentence selects its task, and the other way round. */
export function SourceText({ notes, sources, selected, onSelect }: { notes: string; sources: Source[]; selected: string | null; onSelect: (key: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mark = box.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    // Scrolls only the notes, so the page does not jump while someone is editing a task.
    if (mark && box.current) box.current.scrollTo({ top: mark.offsetTop - box.current.clientHeight / 3 });
  }, [selected]);

  const parts: React.ReactNode[] = [];
  let at = 0;
  const found = sources
    .map((s) => ({ ...s, range: locateSource(notes, s.text) }))
    .filter((s) => s.range !== null)
    .sort((a, b) => a.range!.start - b.range!.start);
  for (const { key, label, range } of found) {
    const { start, end } = range!;
    if (start < at) continue;
    parts.push(notes.slice(at, start));
    parts.push(
      // A real button cannot wrap inside a line of text, so this is a span with a button's behaviour.
      <span
        key={key}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          onSelect(key);
        }}
        aria-pressed={selected === key} aria-label={`${notes.slice(start, end)} Task: ${label}`} onClick={() => onSelect(key)} className={cx("cursor-pointer", selected === key ? "bg-marker text-[#14171a]" : "bg-marker-soft hover:bg-marker hover:text-[#14171a]")}>
        {notes.slice(start, end)}
      </span>,
    );
    at = end;
  }
  parts.push(notes.slice(at));
  return (
    <div ref={box} className="relative max-h-[70dvh] overflow-y-auto font-serif text-base leading-relaxed whitespace-pre-wrap">
      {parts}
    </div>
  );
}
