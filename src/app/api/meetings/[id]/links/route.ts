import { forAdmins, readBody, run } from "@/lib/api";
import { ShareSchema } from "@/lib/schemas";

export const GET = forAdmins(({ db, workspace, id }) =>
  run(db.from("share_links").select("id,include_notes,expires_at").eq("workspace_id", workspace).eq("meeting_id", id).order("created_at").limit(100)));

/** The token is returned once. Only its hash is stored. */
export const POST = forAdmins(async ({ req, db, id }) => {
  const { include_notes, days } = await readBody(req, ShareSchema);
  return { token: await run(db.rpc("create_share_link", { p_meeting: id, p_include_notes: include_notes, p_days: days })) };
});
