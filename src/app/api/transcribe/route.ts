import { addressHash, forAdmins, HttpError, run } from "@/lib/api";
import { transcribe } from "@/lib/transcribe";

/** Seconds. The speech service gets at most 45 of them. */
export const maxDuration = 60;
const MAX_BYTES = 4_000_000; // the host refuses bodies over 4.5 MB, so the browser sends short pieces

/** Turns one short piece of audio into text. The audio is passed on and never stored. */
export const POST = forAdmins(async ({ req, db, workspace }) => {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) throw new HttpError(413, "This piece of audio is too large");
  const audio = await req.arrayBuffer();
  if (audio.byteLength > MAX_BYTES) throw new HttpError(413, "This piece of audio is too large");
  const limit = String(await run(db.rpc("use_ai", { p_workspace: workspace, p_kind: "audio", p_ip_hash: addressHash(req) })));
  if (limit !== "ok") throw new HttpError(429, limit === "minute" ? "Too many requests. Wait a minute and try again." : "The free limit for audio is used up for today. Paste the notes instead, or try again tomorrow.");
  return { text: await transcribe(audio) };
});
