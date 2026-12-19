import { errorResponse, requireUser, HttpError } from "@/lib/server-auth";
import { TaskPatchSchema } from "@/lib/types";
import { z } from "zod";

export const dynamic = "force-dynamic";
const Id = z.string().uuid();

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { db, role, userId } = await requireUser(req);
    const id = Id.safeParse((await ctx.params).id);
    if (!id.success) throw new HttpError(400, "Invalid task id");
    const parsed = TaskPatchSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid update");
    const patch = parsed.data;
    if (Object.keys(patch).length === 0) throw new HttpError(400, "Nothing to update");
    if (role !== "admin") {
      // Employees may only change the status of their own tasks (also enforced by RLS + trigger).
      if (Object.keys(patch).some((k) => k !== "status")) throw new HttpError(403, "Employees can only update task status");
    }
    let q = db.from("tasks").update(patch).eq("id", id.data);
    if (role !== "admin") q = q.eq("owner_id", userId);
    const { data, error } = await q.select().maybeSingle();
    if (error) throw new HttpError(400, error.message);
    if (!data) throw new HttpError(404, "Task not found or not permitted");
    return Response.json(data);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { db } = await requireUser(req, "admin");
    const id = Id.safeParse((await ctx.params).id);
    if (!id.success) throw new HttpError(400, "Invalid task id");
    const { data, error } = await db.from("tasks").delete().eq("id", id.data).select("id");
    if (error) throw new HttpError(400, error.message);
    if (!data?.length) throw new HttpError(404, "Task not found");
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
