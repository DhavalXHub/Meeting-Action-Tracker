import { done, forSignedIn, HttpError, mustChange, readBody, run } from "@/lib/api";
import { WorkspacePatchSchema, WorkspaceSchema } from "@/lib/schemas";

export const PATCH = forSignedIn(async ({ req, db, id }) => {
  const patch = await readBody(req, WorkspacePatchSchema);
  if (Object.keys(patch).length === 0) throw new HttpError(400, "Nothing to update");
  return mustChange(db.from("workspaces").update(patch).eq("id", id).select("id"), "workspace");
});

/** Deletes everything in the workspace. The owner has to send its exact name. */
export const DELETE = forSignedIn(async ({ req, db, id }) => {
  const { name } = await readBody(req, WorkspaceSchema);
  await run(db.rpc("delete_workspace", { p_workspace: id, p_name: name }));
  return done();
});
