import { extractTasks } from "@/lib/extract";
import { errorResponse, HttpError, rateLimit, readBody, requireUser } from "@/lib/server-auth";
import { ExtractRequestSchema } from "@/lib/types";

const MAX_BYTES = 250_000; // 50,000 characters, allowing for scripts that need several bytes each

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    rateLimit(`extract:ip:${ip}`, 60);
    const { userId } = await requireUser(req, "admin");
    rateLimit(`extract:user:${userId}`);
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) throw new HttpError(413, "These notes are too long");
    const { notes, meeting_date } = await readBody(req, ExtractRequestSchema);
    return Response.json(await extractTasks(notes, meeting_date));
  } catch (e) {
    return errorResponse(e);
  }
}
