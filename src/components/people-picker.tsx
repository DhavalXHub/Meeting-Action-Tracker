"use client";
import { ACCESS_LABEL, NOTES_ACCESS, type NotesAccess } from "@/lib/types";
import { useApp } from "./app-context";
import { Field, fieldCls } from "./ui";

/** Who was there, and who may read the notes. */
export function PeoplePicker({ people, access, onPeople, onAccess }: { people: string[]; access: NotesAccess; onPeople: (ids: string[]) => void; onAccess: (access: NotesAccess) => void }) {
  const { profiles } = useApp();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <fieldset>
        <legend className="mb-1 text-xs font-medium text-muted">Who was there</legend>
        <div className="flex max-h-40 flex-wrap gap-x-4 overflow-y-auto">
          {profiles.map((p) => (
            <label key={p.id} className="flex min-h-11 items-center gap-2 md:min-h-8">
              <input type="checkbox" className="size-4 accent-ink" checked={people.includes(p.id)} onChange={(e) => onPeople(e.target.checked ? [...people, p.id] : people.filter((id) => id !== p.id))} />
              {p.full_name}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Who can read the notes" hint="Everyone still sees the sentence their own task came from.">
        <select value={access} onChange={(e) => onAccess(e.target.value as NotesAccess)} className={`${fieldCls} w-full`}>
          {NOTES_ACCESS.map((a) => (
            <option key={a} value={a}>
              {ACCESS_LABEL[a]}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}
