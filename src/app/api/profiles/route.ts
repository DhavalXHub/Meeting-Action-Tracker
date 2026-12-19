import { errorResponse, requireUser, HttpError } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

// Admins see everyone (to assign owners); employees only see themselves (RLS).
export async function GET(req: Request) {
  try {
    const { db } = await requireUser(req);
    const { data, error } = await db.from("profiles").select("id, full_name, email, role, created_at").order("full_name");
    if (error) throw new HttpError(400, error.message);
    return Response.json(data);
  } catch (e) {
    return errorResponse(e);
  }
}
