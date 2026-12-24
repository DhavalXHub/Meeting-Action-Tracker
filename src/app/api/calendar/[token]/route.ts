import { forEveryone, HttpError, run } from "@/lib/api";
import { deadlinesToIcs, type Deadline } from "@/lib/export";
import { TokenSchema } from "@/lib/schemas";

/** Calendar apps fetch this address themselves, so the token has to be part of it. */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  return forEveryone(async ({ db }) => {
    const parsed = TokenSchema.safeParse({ token: token.replace(/\.ics$/, "") });
    const deadlines = parsed.success ? await run<Deadline[] | null>(db.rpc("read_calendar", { p_token: parsed.data.token })) : null;
    if (!deadlines) throw new HttpError(404, "This calendar link has ended");
    return new Response(deadlinesToIcs(deadlines), { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=900" } });
  })(req);
}
