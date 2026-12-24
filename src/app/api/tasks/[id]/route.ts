import { DatabaseError, errorResponse, HttpError, parseId, readBody, requireUser } from "@/lib/server-auth";
import { TaskPatchSchema } from "@/lib/types";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Context) {
  try {
    const { db, role, userId } = await requireUser(req);
    const id = parseId((await ctx.params).id);
    const patch = await readBody(req, TaskPatchSchema);
    if (Object.keys(patch).length === 0) throw new HttpError(400, "Nothing to update");
    // Employees may only change the status of their own tasks (also enforced by RLS + trigger).
    if (role !== "admin" && Object.keys(patch).some((k) => k !== "status")) throw new HttpError(403, "Only admins can change more than the status");
    let query = db.from("tasks").update(patch).eq("id", id);
    if (role !== "admin") query = query.eq("owner_id", userId);
    const { data, error } = await query.select("id");
    if (error) throw new DatabaseError(error);
    if (!data.length) throw new HttpError(404, "This task no longer exists or is not yours");
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, ctx: Context) {
  try {
    const { db } = await requireUser(req, "admin");
    const { data, error } = await db.from("tasks").delete().eq("id", parseId((await ctx.params).id)).select("id");
    if (error) throw new DatabaseError(error);
    if (!data.length) throw new HttpError(404, "This task no longer exists");
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
