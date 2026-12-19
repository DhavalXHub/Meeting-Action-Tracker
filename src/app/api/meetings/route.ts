import { errorResponse, requireUser, HttpError } from "@/lib/server-auth";
import { CreateMeetingSchema } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { db } = await requireUser(req);
    const { data, error } = await db.from("meetings").select("*").order("meeting_date", { ascending: false }).limit(200);
    if (error) throw new HttpError(400, error.message);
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
    if (error) throw new HttpError(400, error.message);
    return Response.json({ id: data }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
