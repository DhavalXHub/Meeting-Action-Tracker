import { forSignedIn, readBody, run } from "@/lib/api";
import { TokenSchema } from "@/lib/schemas";

export const POST = forSignedIn(async ({ req, db }) => {
  const { token } = await readBody(req, TokenSchema);
  return { workspace: await run(db.rpc("accept_invitation", { p_token: token })) };
});
