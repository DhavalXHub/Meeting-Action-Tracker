import { forEveryone, HttpError, readBody, run } from "@/lib/api";
import { TokenSchema } from "@/lib/schemas";

/** Shows a visitor which workspace an invitation is for, before they sign in. */
export const POST = forEveryone(async ({ req, db }) => {
  const { token } = await readBody(req, TokenSchema);
  const [invitation] = (await run(db.rpc("preview_invitation", { p_token: token }))) ?? [];
  if (!invitation) throw new HttpError(404, "This invitation has ended. Ask for a new link.");
  return invitation;
});
