import { forSignedIn, readBody, run } from "@/lib/api";
import { WorkspaceSchema } from "@/lib/schemas";

/** The workspaces this person belongs to, with their role in each. */
export const GET = forSignedIn(async ({ db, userId }) => {
  const [workspaces, memberships] = await Promise.all([
    run(db.from("workspaces").select("id,name,day_first").order("created_at").limit(200)),
    run(db.from("memberships").select("workspace_id,role").eq("user_id", userId).limit(200)),
  ]);
  const roles = new Map((memberships ?? []).map((m) => [m.workspace_id, m.role]));
  return (workspaces ?? []).map((w) => ({ ...w, role: roles.get(w.id) }));
});

export const POST = forSignedIn(async ({ req, db }) => {
  const { name } = await readBody(req, WorkspaceSchema);
  return Response.json({ id: await run(db.rpc("create_workspace", { p_name: name })) }, { status: 201 });
});
