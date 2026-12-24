import { forAdmins, readBody, run } from "@/lib/api";
import { SaveMeetingSchema } from "@/lib/schemas";

/** Saves an approved meeting with its tasks, decisions and questions, all or nothing. */
export const POST = forAdmins(async ({ req, db, workspace }) => {
  const { id, ...meeting } = await readBody(req, SaveMeetingSchema);
  await run(db.rpc("save_meeting", { p_workspace: workspace, p_id: id, p_meeting: meeting }));
  return Response.json({ id }, { status: 201 });
});
