import { done, forAdmins, readBody, run } from "@/lib/api";
import { AddToMeetingSchema } from "@/lib/schemas";

/** Adds tasks, decisions and questions found when the notes were read again. */
export const POST = forAdmins(async ({ req, db, id }) => {
  const { tasks, items } = await readBody(req, AddToMeetingSchema);
  await run(db.rpc("add_to_meeting", { p_meeting: id, p_tasks: tasks, p_items: items }));
  return done();
});
