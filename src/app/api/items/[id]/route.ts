import { forAdmins, HttpError, mustChange, readBody } from "@/lib/api";
import { ItemPatchSchema } from "@/lib/schemas";

/** Decisions and open questions. */
export const PATCH = forAdmins(async ({ req, db, workspace, id }) => {
  const patch = await readBody(req, ItemPatchSchema);
  if (Object.keys(patch).length === 0) throw new HttpError(400, "Nothing to update");
  return mustChange(db.from("meeting_items").update(patch).eq("workspace_id", workspace).eq("id", id).select("id"), "item");
});

export const DELETE = forAdmins(({ db, workspace, id }) => mustChange(db.from("meeting_items").delete().eq("workspace_id", workspace).eq("id", id).select("id"), "item"));
