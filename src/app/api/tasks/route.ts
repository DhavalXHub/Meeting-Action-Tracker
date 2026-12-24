import { DatabaseError, errorResponse, requireUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

// RLS limits employees to their own tasks; admins see all.
export async function GET(req: Request) {
  try {
    const { db } = await requireUser(req);
    const { data, error } = await db.from("tasks").select("*").order("created_at", { ascending: false }).limit(1000);
    if (error) throw new DatabaseError(error);
    return Response.json(data);
  } catch (e) {
    return errorResponse(e);
  }
}
