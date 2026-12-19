import { supabaseConfigured } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({
    mode: supabaseConfigured() ? "supabase" : "demo",
    ai: process.env.GEMINI_API_KEY ? "gemini" : "rule-based",
  });
}
