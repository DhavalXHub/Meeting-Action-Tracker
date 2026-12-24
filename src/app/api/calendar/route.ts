import { done, forSignedIn, run } from "@/lib/api";

export const GET = forSignedIn(async ({ db, userId }) => ({ on: Boolean(await run(db.from("calendar_feeds").select("created_at").eq("user_id", userId).maybeSingle())) }));

/** Makes a new private calendar address. The old one stops working. */
export const POST = forSignedIn(async ({ db }) => ({ token: await run(db.rpc("create_calendar_feed")) }));

export const DELETE = forSignedIn(async ({ db, userId }) => {
  await run(db.from("calendar_feeds").delete().eq("user_id", userId));
  return done();
});
