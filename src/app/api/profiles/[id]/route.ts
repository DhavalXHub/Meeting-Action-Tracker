import { DatabaseError, errorResponse, HttpError, parseId, readBody, requireUser } from "@/lib/server-auth";
import { RolePatchSchema } from "@/lib/types";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { db } = await requireUser(req, "admin");
    const id = parseId((await ctx.params).id);
    const { role } = await readBody(req, RolePatchSchema);
    if (role !== "admin") {
      const { data: others, error } = await db.from("profiles").select("id").eq("role", "admin").neq("id", id).limit(1);
      if (error) throw new DatabaseError(error);
      if (!others.length) throw new HttpError(400, "At least one admin is required");
    }
    const { data, error } = await db.from("profiles").update({ role }).eq("id", id).select("id");
    if (error) throw new DatabaseError(error);
    if (!data.length) throw new HttpError(404, "This person no longer has an account");
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
