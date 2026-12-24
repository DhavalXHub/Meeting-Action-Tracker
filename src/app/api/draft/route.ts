import { z } from "zod";
import { done, forAdmins, readBody, run } from "@/lib/api";

/** One unfinished meeting per person and workspace. */
export const GET = forAdmins(async ({ db, workspace, userId }) => {
  const draft = await run(db.from("drafts").select("data").eq("workspace_id", workspace).eq("user_id", userId).maybeSingle());
  return draft?.data ?? null;
});

export const PUT = forAdmins(async ({ req, db, workspace, userId }) => {
  const data = await readBody(req, z.record(z.string(), z.unknown()));
  const changed = await run(db.from("drafts").update({ data, updated_at: new Date().toISOString() }).eq("workspace_id", workspace).eq("user_id", userId).select("user_id"));
  if (!changed?.length) await run(db.from("drafts").insert({ workspace_id: workspace, data }));
  return done();
});

export const DELETE = forAdmins(async ({ db, workspace, userId }) => {
  await run(db.from("drafts").delete().eq("workspace_id", workspace).eq("user_id", userId));
  return done();
});
