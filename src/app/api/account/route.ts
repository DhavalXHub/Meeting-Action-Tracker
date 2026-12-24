import { done, forSignedIn, HttpError, mustChange, readBody, run } from "@/lib/api";
import { AccountPatchSchema } from "@/lib/schemas";

export const GET = forSignedIn(({ db, userId }) => run(db.from("profiles").select("id,full_name,email,time_zone").eq("id", userId).maybeSingle()));

export const PATCH = forSignedIn(async ({ req, db, userId }) => {
  const patch = await readBody(req, AccountPatchSchema);
  if (Object.keys(patch).length === 0) throw new HttpError(400, "Nothing to update");
  return mustChange(db.from("profiles").update(patch).eq("id", userId).select("id"), "account");
});

export const DELETE = forSignedIn(async ({ db }) => {
  await run(db.rpc("delete_account"));
  return done();
});
