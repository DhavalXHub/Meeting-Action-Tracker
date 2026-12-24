import { done, forMembers, run } from "@/lib/api";

/** Marks every notification in this workspace as read. */
export const POST = forMembers(async ({ db, workspace, userId }) => {
  await run(db.from("notifications").update({ read_at: new Date().toISOString() }).eq("workspace_id", workspace).eq("user_id", userId).is("read_at", null));
  return done();
});
