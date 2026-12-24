import { forEveryone, run } from "@/lib/api";

/** Answers 200 only when the database answers too. */
export const GET = forEveryone(async ({ db }) => ({ ok: await run(db.rpc("ping")) }));
