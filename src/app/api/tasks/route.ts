import { errorResponse, readAll, requireUser } from "@/lib/server-auth";

// RLS limits employees to their own tasks; admins see all.
export async function GET(req: Request) {
  try {
    const { db } = await requireUser(req);
    return Response.json(await readAll((from, to) => db.from("tasks").select("*").order("created_at", { ascending: false }).order("id").range(from, to)));
  } catch (e) {
    return errorResponse(e);
  }
}
