"use client";
import { Columns3, Download, List, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { tasksToCsv } from "@/lib/export";
import { byDeadline, DUE_LABEL, filterTasks, isOpen, type TaskFilters } from "@/lib/tasks";
import { PRIORITIES, STATUS_LABEL, STATUSES, type Status, type Task } from "@/lib/types";
import { useApp } from "./app-context";
import { NewTaskDialog, TaskDialog } from "./task-dialog";
import { BulkBar, type BulkChange, capitalise, DueDate, StatusSelect, TaskNotes } from "./task-parts";
import { Button, cx, Dialog, download, Empty, Field, fieldCls, PageHeader, SectionTitle, useNotify } from "./ui";

const PAGE = 100;
const SORTS = {
  deadline: ["Deadline", byDeadline],
  newest: ["Newest", (a: Task, b: Task) => b.created_at.localeCompare(a.created_at)],
  priority: ["Priority", (a: Task, b: Task) => PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) || byDeadline(a, b)],
} as const;
type Sort = keyof typeof SORTS;

/** Keeps filters in the address, so a filtered list can be bookmarked, shared and refreshed. */
function useFilters() {
  const params = useSearchParams();
  const get = (key: string) => params.get(key) ?? "";
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  };
  return { get, set, clear: () => window.history.replaceState(null, "", window.location.pathname), any: [...params.keys()].some((k) => k !== "view"), text: params.toString() };
}

type Saved = { name: string; query: string };
/** Named filters, kept in this browser for this workspace. */
function useSavedFilters(key: string) {
  const [list, setList] = useState<Saved[]>([]);
  useEffect(() => {
    try {
      // Read after the first drawing, because the server has no storage.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setList(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      // Unreadable filters are left out.
    }
  }, [key]);
  const save = (next: Saved[]) => {
    localStorage.setItem(key, JSON.stringify(next));
    setList(next);
  };
  return { list, save };
}

export function TasksPage() {
  const { workspace, tasks, profiles, today, isAdmin, ownerOf, meetingOf, updateTask } = useApp();
  const notify = useNotify();
  const filters = useFilters();
  const [editing, setEditing] = useState<Task | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState(false);
  const saved = useSavedFilters(`mat-filters-${workspace.id}`);
  const current = saved.list.find((f) => f.query === filters.text);
  const board = filters.get("view") === "board";

  const sort: Sort = filters.get("sort") in SORTS ? (filters.get("sort") as Sort) : "deadline";
  const query = Object.fromEntries(["q", "status", "owner", "priority", "due"].map((k) => [k, filters.get(k)])) as TaskFilters;
  const rows = filterTasks(tasks, query, today).sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || SORTS[sort][1](a, b));
  const chosen = rows.filter((t) => selected.has(t.id));

  const applyToSelected = async (change: BulkChange) => {
    const patch = change.owner_id ? { ...change, owner_name: null } : change;
    const results = await Promise.all(chosen.map((t) => updateTask(t, patch)));
    const saved = results.filter(Boolean).length;
    if (saved) notify.done(`${saved} ${saved === 1 ? "task" : "tasks"} changed`);
    setSelected(new Set());
  };
  const filter = (key: string, label: string, options: [string, string][]) => (
    <select aria-label={label} className={cx(fieldCls, "min-w-0 px-2", filters.get(key) && key !== "sort" && "border-ink font-medium")} value={filters.get(key)} onChange={(e) => filters.set(key, e.target.value)}>
      <option value="">{label}</option>
      {options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <PageHeader title="Tasks" note={rows.length === tasks.length ? `${tasks.length} in total` : `${rows.length} of ${tasks.length}`}>
        {rows.length > 0 && (
          <Button variant="secondary" onClick={() => download("tasks.csv", "text/csv", tasksToCsv(rows, ownerOf, meetingOf))}>
            <Download size={16} /> Download this list
          </Button>
        )}
        <Button variant="secondary" onClick={() => filters.set("view", board ? "" : "board")}>
          {board ? <List size={16} /> : <Columns3 size={16} />} {board ? "Show as list" : "Show as board"}
        </Button>
        {isAdmin && (
          <Button onClick={() => setAdding(true)}>
            <Plus size={16} /> New task
          </Button>
        )}
      </PageHeader>
      <div role="search" className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <input type="search" aria-label="Search tasks" placeholder="Search tasks" value={filters.get("q")} onChange={(e) => filters.set("q", e.target.value)} className={cx(fieldCls, "col-span-2 sm:w-56")} />
        {filter("status", "Any status", [["open", "All open"], ...STATUSES.map((s): [string, string] => [s, STATUS_LABEL[s]])])}
        {filter("owner", "Any owner", [["none", "Unassigned"], ...profiles.map((p): [string, string] => [p.id, p.full_name])])}
        {filter("due", "Any date", Object.entries(DUE_LABEL).filter(([k]) => k !== "done"))}
        {filter("priority", "Any priority", PRIORITIES.map((p): [string, string] => [p, capitalise(p)]))}
        {filter("sort", "Sort by deadline", [["newest", "Sort by newest"], ["priority", "Sort by priority"]])}
        {filters.any && (
          <Button variant="quiet" onClick={filters.clear}>
            Clear
          </Button>
        )}
        {filters.any && !current && (
          <Button variant="quiet" onClick={() => setNaming(true)}>
            Save this filter
          </Button>
        )}
        {current && (
          <Button variant="quiet" onClick={() => saved.save(saved.list.filter((f) => f !== current))}>
            Forget “{current.name}”
          </Button>
        )}
      </div>
      {saved.list.length > 0 && (
        <ul aria-label="Saved filters" className="mb-4 flex flex-wrap gap-2">
          {saved.list.map((f) => (
            <li key={f.query}>
              <button aria-pressed={f === current} onClick={() => window.history.replaceState(null, "", `?${f.query}`)} className={cx("min-h-11 rounded-md border px-3 md:min-h-8", f === current ? "border-ink font-medium" : "border-line text-muted hover:text-ink")}>
                {f.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {isAdmin && chosen.length > 0 && <BulkBar count={chosen.length} onApply={applyToSelected} onClear={() => setSelected(new Set())} />}
      {rows.length === 0 ? (
        <Empty title={tasks.length ? "No tasks match" : "No tasks yet"}>{tasks.length ? "Remove a filter to see more." : "Tasks appear here once you approve them from a meeting."}</Empty>
      ) : board ? (
        <Board tasks={rows} limit={limit} onOpen={setEditing} />
      ) : (
        <>
          <div className="flex items-center gap-x-3 border-b border-ink/70 pr-1 text-xs text-muted lg:grid lg:grid-cols-[auto_1fr_10rem_12rem_8.5rem]">
            <label className="flex h-11 items-center gap-2 md:h-8">
              <span className="flex w-11 justify-center lg:w-8">
                <input
                  type="checkbox"
                  className="size-4 accent-ink"
                  aria-label="Select all shown"
                  checked={rows.slice(0, limit).every((t) => selected.has(t.id))}
                  onChange={(e) => setSelected(new Set(e.target.checked ? rows.slice(0, limit).map((t) => t.id) : []))}
                />
              </span>
              <span className="lg:hidden">Select all shown</span>
            </label>
            {["Task", "Owner", "Deadline", "Status"].map((name) => (
              <span key={name} className="hidden lg:block">
                {name}
              </span>
            ))}
          </div>
          <ul className="divide-y divide-line border-b border-line">
            {rows.slice(0, limit).map((t) => (
              <li key={t.id} className={cx("grid grid-cols-[auto_1fr_8.5rem] items-center pr-1 gap-x-3 gap-y-1 py-2 lg:grid-cols-[auto_1fr_10rem_12rem_8.5rem]", selected.has(t.id) && "bg-marker-soft")}>
                <label className="row-span-2 flex size-11 items-center justify-center self-start lg:row-span-1 lg:size-8 lg:self-center">
                  <input
                    type="checkbox"
                    aria-label={`Select ${t.title}`}
                    className="size-4 accent-ink"
                    checked={selected.has(t.id)}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(t.id);
                      else next.delete(t.id);
                      setSelected(next);
                    }}
                  />
                </label>
                <button className="col-span-2 min-w-0 py-1 text-left lg:col-span-1" onClick={() => setEditing(t)}>
                  <span className={cx("block font-medium", t.status === "completed" && "text-muted line-through")}>{t.title}</span>
                  <span className="block text-muted">
                    <span className="flex flex-wrap gap-x-3">
                      {meetingOf(t) && <span>{meetingOf(t)}</span>}
                      <TaskNotes task={t} statusShown />
                    </span>
                  </span>
                </button>
                <div className="min-w-0 lg:contents">
                  <span className={cx("block", !t.owner_id && "font-medium")}>{ownerOf(t)}</span>
                  <DueDate task={t} />
                </div>
                <StatusSelect task={t} />
              </li>
            ))}
          </ul>
        </>
      )}
      {rows.length > limit && (
        <Button variant="secondary" className="mt-4" onClick={() => setLimit(limit + PAGE)}>
          Show {Math.min(PAGE, rows.length - limit)} more
        </Button>
      )}
      {editing && <TaskDialog task={editing} onClose={() => setEditing(null)} />}
      {adding && <NewTaskDialog onClose={() => setAdding(false)} />}
      {naming && (
        <Dialog title="Save this filter" onClose={() => setNaming(false)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saved.save([...saved.list, { name: String(new FormData(e.currentTarget).get("name")).trim(), query: filters.text }]);
              setNaming(false);
            }}
          >
            <Field label="Name" hint="Kept in this browser">
              <input name="name" required pattern=".*\S.*" maxLength={40} className={`${fieldCls} w-full`} />
            </Field>
            <div className="flex justify-end">
              <Button type="submit">Save</Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

/** One column per status. Cards move by dragging, or with the status menu on each card. */
function Board({ tasks, limit, onOpen }: { tasks: Task[]; limit: number; onOpen: (t: Task) => void }) {
  const { ownerOf, setStatus } = useApp();
  const [over, setOver] = useState<Status | null>(null);
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-3">
      {STATUSES.map((status) => {
        const list = tasks.filter((t) => t.status === status);
        return (
          <section
            key={status}
            aria-label={STATUS_LABEL[status]}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(status);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const task = tasks.find((t) => t.id === e.dataTransfer.getData("text/plain"));
              if (task && task.status !== status) void setStatus(task, status);
            }}
            className={cx("rounded-md lg:min-h-60", over === status && "bg-line/60")}
          >
            <SectionTitle count={list.length}>{STATUS_LABEL[status]}</SectionTitle>
            <ul className="space-y-2 pt-2">
              {list.slice(0, limit).map((t) => (
                <li key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)} className="rounded-md border border-line bg-surface p-3">
                  <button className="mb-1 block w-full text-left font-medium" onClick={() => onOpen(t)}>
                    {t.title}
                  </button>
                  <p className="mb-2 flex flex-wrap gap-x-3 text-muted">
                    <span className={cx(!t.owner_id && "font-medium text-ink")}>{ownerOf(t)}</span>
                    <DueDate task={t} />
                    {t.status === "blocked" && <span>{t.blocked_reason}</span>}
                  </p>
                  <StatusSelect task={t} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
