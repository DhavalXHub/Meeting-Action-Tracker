"use client";
import { useState } from "react";
import type { weeklyTrend } from "@/lib/tasks";
import { cx, formatDate } from "./ui";

const SERIES = [
  { key: "added", label: "Added", color: "bg-series-1" },
  { key: "finished", label: "Finished", color: "bg-series-2" },
] as const;

/** Rounds up to 2, 5 or 10 times a power of ten, or an even number, so the middle line is whole. */
function top(max: number): number {
  const unit = 10 ** Math.floor(Math.log10(Math.max(max, 2)));
  return [2, 4, 6, 10, 20].map((n) => n * unit).find((n) => n >= max)!;
}
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Tasks added and finished per week, with the same numbers as a table. */
export function TrendChart({ weeks }: { weeks: ReturnType<typeof weeklyTrend> }) {
  const [active, setActive] = useState<number | null>(null);
  const max = top(Math.max(...weeks.flatMap((w) => [w.added, w.finished])));
  return (
    <div className="pt-3">
      <ul className="mb-3 flex gap-4 text-muted">
        {SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className={cx("size-2.5 rounded-xs", s.color)} /> {s.label}
          </li>
        ))}
      </ul>
      <div aria-hidden className="relative h-32 pl-7" onMouseLeave={() => setActive(null)}>
        {[max, max / 2, 0].map((tick) => (
          <div key={tick} className="absolute inset-x-0 flex -translate-y-1/2 items-center gap-2 text-xs text-muted" style={{ top: `${100 - (tick / max) * 100}%` }}>
            <span className="w-5 text-right">{tick}</span>
            <span className="h-px flex-1 bg-line" />
          </div>
        ))}
        <div className="relative flex h-full">
          {weeks.map((w, i) => (
            <div key={w.start} onMouseEnter={() => setActive(i)} className={cx("flex flex-1 items-end justify-center gap-0.5", active === i && "bg-line/40")}>
              {SERIES.map((s) => (
                <span key={s.key} className={cx("w-full max-w-3 rounded-t-sm", s.color)} style={{ height: `${(w[s.key] / max) * 100}%` }} />
              ))}
            </div>
          ))}
        </div>
        {active !== null && (
          <div className={cx("absolute top-0 z-10 rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-lg", active < weeks.length / 2 ? "right-0" : "left-8")}>
            <p className="font-medium">Week of {day(weeks[active].start)}</p>
            <p>{weeks[active].added} added</p>
            <p>{weeks[active].finished} finished</p>
          </div>
        )}
      </div>
      <div aria-hidden className="mt-1.5 flex pl-7 text-center text-xs text-muted">
        {weeks.map((w, i) => (
          <span key={w.start} className="flex-1 whitespace-nowrap">
            {i % 2 === 0 && day(w.start)}
          </span>
        ))}
      </div>
      <details className="mt-3">
        <summary className="py-1 text-muted">Show as a table</summary>
        <table className="mt-1 w-full max-w-sm text-left">
          <thead className="text-muted">
            <tr>
              <th className="py-1 font-normal">Week of</th>
              <th className="py-1 text-right font-normal">Added</th>
              <th className="py-1 text-right font-normal">Finished</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.start} className="border-t border-line">
                <td className="py-1">{formatDate(w.start)}</td>
                <td className="py-1 text-right">{w.added}</td>
                <td className="py-1 text-right">{w.finished}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
