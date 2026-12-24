import { z } from "zod";
import { done, forAdmins, readBody, run } from "@/lib/api";

export const POST = forAdmins(async ({ req, db, id }) => {
  const { approve } = await readBody(req, z.object({ approve: z.boolean() }));
  await run(db.rpc("decide_request", { p_request: id, p_approve: approve }));
  return done();
});
