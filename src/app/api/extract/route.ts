import { addressHash, forAdmins, HttpError, readBody, run } from "@/lib/api";
import { extractFromNotes } from "@/lib/extract";
import { ExtractRequestSchema } from "@/lib/schemas";

/** Seconds. The AI gets at most 45 of them. */
export const maxDuration = 60;
const MAX_BYTES = 250_000; // 50,000 characters, allowing for scripts that need several bytes each
const LIMIT: Record<string, string> = {
  user: "You have reached today's limit for AI requests.",
  workspace: "This workspace has reached today's limit for AI requests.",
  app: "The app has reached its free AI limit for today.",
};

export const POST = forAdmins(async ({ req, db, workspace }) => {
  const { notes, meeting_date, day_first } = await readBody(req, ExtractRequestSchema, MAX_BYTES);
  const limit = String(await run(db.rpc("use_ai", { p_workspace: workspace, p_kind: "text", p_ip_hash: addressHash(req) })));
  if (limit === "minute") throw new HttpError(429, "Too many requests. Wait a minute and try again.");
  return extractFromNotes(notes, meeting_date, day_first, LIMIT[limit]);
});
