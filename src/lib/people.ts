import type { Profile } from "./types";

const words = (name: string) => name.trim().toLowerCase().split(/\s+/);

/**
 * Finds the one person a name in the notes refers to. A lone first name counts only
 * when exactly one person has it; anything uncertain returns null so a human decides.
 */
export function matchProfile(name: string | null, profiles: Profile[]): Profile | null {
  if (!name?.trim()) return null;
  const wanted = words(name);
  const only = (found: Profile[]) => (found.length === 1 ? found[0] : null);
  const exact = profiles.filter((p) => words(p.full_name).join(" ") === wanted.join(" "));
  if (exact.length > 0) return only(exact);
  return wanted.length === 1 ? only(profiles.filter((p) => words(p.full_name)[0] === wanted[0])) : null;
}
