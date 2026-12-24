import { extractTasks } from "@/lib/extract";
import { errorResponse, rateLimit, requireUser, supabaseConfigured, HttpError } from "@/lib/server-auth";
import { ExtractRequestSchema } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    // In production mode only admins may run extraction. Demo mode has no accounts.
    if (supabaseConfigured()) {
      rateLimit(`extract:ip:${ip}`, 60);
      const { userId } = await requireUser(req, "admin");
      rateLimit(`extract:user:${userId}`);
    } else rateLimit(`extract:ip:${ip}`);
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > 120_000) throw new HttpError(413, "Request too large");
    const body = await req.json().catch(() => null);
    const parsed = ExtractRequestSchema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request");
    const result = await extractTasks(parsed.data.notes, parsed.data.meeting_date);
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
