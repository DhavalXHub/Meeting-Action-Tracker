import { forMembers, HttpError, mustChange, readBody, run } from "@/lib/api";
import { TaskPatchSchema } from "@/lib/schemas";

/** The latest comments and history, oldest first, which only an open task needs. */
export const GET = forMembers(async ({ db, workspace, id }) => {
  const [comments, events] = await Promise.all([
    run(db.from("task_comments").select("id,author_id,author_name,body,created_at").eq("workspace_id", workspace).eq("task_id", id).order("created_at", { ascending: false }).limit(500)),
    run(db.from("task_events").select("id,actor_name,field,old_value,new_value,created_at").eq("workspace_id", workspace).eq("task_id", id).order("id", { ascending: false }).limit(500)),
  ]);
  return { comments: comments?.reverse() ?? [], events: events?.reverse() ?? [] };
});

// What a member may change is decided by the database, which knows whose task it is.
export const PATCH = forMembers(async ({ req, db, workspace, id }) => {
  const { accepted, ...patch } = await readBody(req, TaskPatchSchema);
  const change = accepted === undefined ? patch : { ...patch, accepted_at: accepted ? new Date().toISOString() : null };
  if (Object.keys(change).length === 0) throw new HttpError(400, "Nothing to update");
  return mustChange(db.from("tasks").update(change).eq("workspace_id", workspace).eq("id", id).select("id"), "task");
});

export const DELETE = forMembers(({ db, workspace, id }) => mustChange(db.from("tasks").delete().eq("workspace_id", workspace).eq("id", id).select("id"), "task"));
