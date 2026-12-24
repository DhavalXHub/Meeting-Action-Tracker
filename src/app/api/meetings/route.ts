import { DatabaseError, errorResponse, readAll, readBody, requireUser } from "@/lib/server-auth";
import { CreateMeetingSchema } from "@/lib/types";

// The list never includes notes. Admins read them one meeting at a time.
export async function GET(req: Request) {
  try {
    const { db } = await requireUser(req);
    const meetings = await readAll((from, to) =>
      db.from("meetings").select("id, title, meeting_date, created_by, created_at").order("meeting_date", { ascending: false }).order("id").range(from, to),
    );
    return Response.json(meetings);
  } catch (e) {
    return errorResponse(e);
  }
}

// Admin approves reviewed tasks: meeting + tasks are saved atomically via RPC.
export async function POST(req: Request) {
  try {
    const { db } = await requireUser(req, "admin");
    const m = await readBody(req, CreateMeetingSchema);
    const { data, error } = await db.rpc("create_meeting_with_tasks", {
      p_title: m.title,
      p_meeting_date: m.meeting_date,
      p_notes: m.original_notes,
      p_tasks: m.tasks,
    });
    if (error) throw new DatabaseError(error);
    return Response.json({ id: data }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
