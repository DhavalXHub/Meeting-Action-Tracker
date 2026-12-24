import { z } from "zod";
import { forMembers, readBody, run } from "@/lib/api";

/** Sent as a POST so that what people search for stays out of server logs. */
export const POST = forMembers(async ({ req, db, workspace }) => {
  const { query } = await readBody(req, z.object({ query: z.string().trim().min(1, "Type something to search for").max(200) }));
  return run(db.rpc("search", { p_workspace: workspace, p_query: query }));
});
