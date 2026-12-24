import { errorResponse, readAll, requireUser } from "@/lib/server-auth";

// Admins see everyone (to assign owners); employees only see themselves (RLS).
export async function GET(req: Request) {
  try {
    const { db } = await requireUser(req);
    return Response.json(await readAll((from, to) => db.from("profiles").select("id, full_name, email, role").order("full_name").order("id").range(from, to)));
  } catch (e) {
    return errorResponse(e);
  }
}
