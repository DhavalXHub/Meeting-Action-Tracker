import { forEveryone, HttpError, readBody, run } from "@/lib/api";
import { TokenSchema } from "@/lib/schemas";

/** The token is sent in the body, so it stays out of addresses and server logs. */
export const POST = forEveryone(async ({ req, db }) => {
  const { token } = await readBody(req, TokenSchema);
  const recap = await run(db.rpc("read_shared_recap", { p_token: token }));
  if (!recap) throw new HttpError(404, "This link has ended or was cancelled");
  return recap;
});
