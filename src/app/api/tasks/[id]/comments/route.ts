import { done, forMembers, readBody, run } from "@/lib/api";
import { CommentSchema } from "@/lib/schemas";

export const POST = forMembers(async ({ req, db, workspace, id }) => {
  const { body } = await readBody(req, CommentSchema);
  await run(db.from("task_comments").insert({ task_id: id, workspace_id: workspace, body }));
  return done();
});
