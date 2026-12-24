import type { Profile } from "./types";

const words = (name: string) => name.trim().toLowerCase().replace(/\./g, "").split(/\s+/);

/**
 * Finds the one person a name in the notes refers to: by full name, then by the other names
 * stored for them, then by first name when exactly one person has it. Anything uncertain
 * returns null so a human decides.
 */
export function matchProfile(name: string | null, profiles: Profile[]): Profile | null {
  if (!name?.trim()) return null;
  const wanted = words(name);
  const only = (found: Profile[]) => (found.length === 1 ? found[0] : null);
  const exact = profiles.filter((p) => words(p.full_name).join(" ") === wanted.join(" "));
  if (exact.length > 0) return only(exact);
  const known = profiles.filter((p) => p.other_names.some((n) => words(n).join(" ") === wanted.join(" ")));
  if (known.length > 0) return only(known);
  return wanted.length === 1 ? only(profiles.filter((p) => words(p.full_name)[0] === wanted[0])) : null;
}
