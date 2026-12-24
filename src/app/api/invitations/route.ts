import { forAdmins, readBody, run } from "@/lib/api";
import { InviteSchema } from "@/lib/schemas";

export const GET = forAdmins(({ db, workspace }) =>
  run(db.from("invitations").select("id,role,email,expires_at,accepted_at").eq("workspace_id", workspace).is("accepted_at", null).gt("expires_at", new Date().toISOString()).order("created_at").limit(200)));

/** The token is returned once. Only its hash is stored. */
export const POST = forAdmins(async ({ req, db, workspace }) => {
  const { role, email, days } = await readBody(req, InviteSchema);
  return { token: await run(db.rpc("create_invitation", { p_workspace: workspace, p_role: role, p_email: email, p_days: days })) };
});
