import { DatabaseError, errorResponse, requireUser, HttpError } from "@/lib/server-auth";
import { CreateMeetingSchema } from "@/lib/types";

export const dynamic = "force-dynamic";

const COLUMNS = "id, title, meeting_date, created_by, created_at";

// Employees see that a meeting exists, never its notes.
export async function GET(req: Request) {
  try {
    const { db, role } = await requireUser(req);
    const columns = role === "admin" ? `${COLUMNS}, original_notes` : COLUMNS;
    const { data, error } = await db.from("meetings").select(columns).order("meeting_date", { ascending: false }).limit(200);
    if (error) throw new DatabaseError(error);
    return Response.json(data);
  } catch (e) {
    return errorResponse(e);
  }
}

// Admin approves reviewed tasks: meeting + tasks are saved atomically via RPC.
export async function POST(req: Request) {
  try {
    const { db } = await requireUser(req, "admin");
    const parsed = CreateMeetingSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request");
    const m = parsed.data;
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
