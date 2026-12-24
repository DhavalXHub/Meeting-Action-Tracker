import { z } from "zod";
import { done, forAdmins, forMembers, HttpError, mustChange, readBody, run } from "@/lib/api";
import { PersonPatchSchema } from "@/lib/schemas";

export const PATCH = forAdmins(async ({ req, db, workspace, id }) => {
  const { role, other_names } = await readBody(req, PersonPatchSchema);
  if (!role && !other_names) throw new HttpError(400, "Nothing to update");
  if (role) await run(db.rpc("set_role", { p_workspace: workspace, p_user: id, p_role: role }));
  if (other_names) await mustChange(db.from("memberships").update({ other_names }).eq("workspace_id", workspace).eq("user_id", id).select("user_id"), "person");
  return done();
});

/** Removes someone and hands over their open tasks. Members use it to leave. */
export const DELETE = forMembers(async ({ req, db, workspace, id }) => {
  const { hand_to } = await readBody(req, z.object({ hand_to: z.string().uuid().nullable() }));
  await run(db.rpc("remove_member", { p_workspace: workspace, p_user: id, p_hand_to: hand_to }));
  return done();
});
