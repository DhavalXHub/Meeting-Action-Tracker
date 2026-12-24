import { done, forMembers, readBody, run } from "@/lib/api";
import { RequestSchema } from "@/lib/schemas";

/** The owner of a task asks for a new date, or says it is not theirs. */
export const POST = forMembers(async ({ req, db, workspace, id }) => {
  const request = await readBody(req, RequestSchema);
  await run(db.from("task_requests").insert({ ...request, task_id: id, workspace_id: workspace }));
  return done();
});
