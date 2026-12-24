import { DatabaseError, errorResponse, HttpError, parseId, readBody, requireUser } from "@/lib/server-auth";
import { MeetingPatchSchema } from "@/lib/types";

type Context = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Context) {
  try {
    const { db } = await requireUser(req, "admin");
    const { data, error } = await db.from("meetings").select("original_notes").eq("id", parseId((await ctx.params).id)).maybeSingle();
    if (error) throw new DatabaseError(error);
    if (!data) throw new HttpError(404, "This meeting no longer exists");
    return Response.json(data);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: Request, ctx: Context) {
  try {
    const { db } = await requireUser(req, "admin");
    const id = parseId((await ctx.params).id);
    const patch = await readBody(req, MeetingPatchSchema);
    if (Object.keys(patch).length === 0) throw new HttpError(400, "Nothing to update");
    const { data, error } = await db.from("meetings").update(patch).eq("id", id).select("id");
    if (error) throw new DatabaseError(error);
    if (!data.length) throw new HttpError(404, "This meeting no longer exists");
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}

// The database deletes the meeting's tasks with it.
export async function DELETE(req: Request, ctx: Context) {
  try {
    const { db } = await requireUser(req, "admin");
    const { data, error } = await db.from("meetings").delete().eq("id", parseId((await ctx.params).id)).select("id");
    if (error) throw new DatabaseError(error);
    if (!data.length) throw new HttpError(404, "This meeting no longer exists");
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
