import { done, forAdmins, forMembers, HttpError, mustChange, readBody, run } from "@/lib/api";
import { MeetingPatchSchema } from "@/lib/schemas";

/** Notes come back as null when this person may not read them. */
export const GET = forMembers(async ({ db, workspace, id }) => {
  const [notes, people] = await Promise.all([
    run<string | null>(db.rpc("meeting_notes", { p_meeting: id })),
    run(db.from("meeting_people").select("user_id").eq("workspace_id", workspace).eq("meeting_id", id).limit(500)),
  ]);
  return { notes, people: (people ?? []).map((p) => p.user_id) };
});

export const PATCH = forAdmins(async ({ req, db, workspace, id }) => {
  const { people, archived, ...patch } = await readBody(req, MeetingPatchSchema);
  const change = archived === undefined ? patch : { ...patch, archived_at: archived ? new Date().toISOString() : null };
  if (Object.keys(change).length === 0 && !people) throw new HttpError(400, "Nothing to update");
  if (Object.keys(change).length > 0) await mustChange(db.from("meetings").update(change).eq("workspace_id", workspace).eq("id", id).select("id"), "meeting");
  if (people) await run(db.rpc("set_meeting_people", { p_meeting: id, p_people: people }));
  return done();
});

export const DELETE = forAdmins(({ db, workspace, id }) => mustChange(db.from("meetings").delete().eq("workspace_id", workspace).eq("id", id).select("id"), "meeting"));
