import { forMembers, HttpError, readAll, readBody, run } from "@/lib/api";
import { TASK_PAGE } from "@/lib/tasks";
import { NewTaskSchema } from "@/lib/schemas";

const COLUMNS =
  "id,meeting_id,title,description,owner_id,owner_name,helpers,deadline,date_changes,priority,status,blocked_reason,checklist,source_context,accepted_at,completed_at,created_by,created_at,updated_at";

// One reply holds a limited number of tasks, because the host limits its size. The browser asks for the next part.
export const GET = forMembers(async ({ req, db, workspace }) => {
  const start = Number(new URL(req.url).searchParams.get("from") ?? 0);
  if (!Number.isInteger(start) || start < 0) throw new HttpError(400, "That page is not valid");
  return readAll(
    (from, to) => db.from("tasks").select(COLUMNS).eq("workspace_id", workspace).order("created_at", { ascending: false }).order("id").range(start + from, start + to),
    TASK_PAGE,
  );
});

export const POST = forMembers(async ({ req, db, workspace, userId, role }) => {
  const task = await readBody(req, NewTaskSchema);
  // Members may write down their own work, not give work to others.
  if (role === "member" && task.owner_id !== userId) throw new HttpError(403, "Only admins can give a task to someone else");
  const saved = await run(db.from("tasks").insert({ ...task, workspace_id: workspace, created_by: userId }).select("id").single());
  return Response.json(saved, { status: 201 });
});
