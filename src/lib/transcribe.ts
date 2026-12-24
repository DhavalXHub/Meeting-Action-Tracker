import "server-only";
import { HttpError } from "./api";
import { GROQ_URL } from "./extract";

export const audioReady = () => Boolean(process.env.GROQ_API_KEY);

const starts = (bytes: Uint8Array, text: string, at = 0) => [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));

/** Decides the type from the file's own first bytes, not from what the browser claims. */
export function audioType(audio: ArrayBuffer): "wav" | "webm" | "mp4" | "ogg" | null {
  const bytes = new Uint8Array(audio.slice(0, 16));
  if (starts(bytes, "RIFF") && starts(bytes, "WAVE", 8)) return "wav";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "webm";
  if (starts(bytes, "ftyp", 4)) return "mp4";
  if (starts(bytes, "OggS")) return "ogg";
  return null;
}

/** Sends one piece of audio to Groq's Whisper model and returns the words. Nothing is kept. */
export async function transcribe(audio: ArrayBuffer): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new HttpError(503, "Audio is not set up on this server");
  const type = audioType(audio);
  if (!type) throw new HttpError(400, "This is not a recording the app can read");
  const form = new FormData();
  form.set("file", new Blob([audio]), `audio.${type}`);
  form.set("model", process.env.GROQ_SPEECH_MODEL || "whisper-large-v3");
  form.set("response_format", "json");
  form.set("temperature", "0");
  const res = await fetch(`${GROQ_URL}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(45_000) }).catch(() => null);
  if (res?.status === 429) throw new HttpError(429, "The free limit for audio is used up for now. Try again in an hour, or paste the notes.");
  if (!res?.ok) {
    console.warn(JSON.stringify({ event: "transcription_failed", status: res?.status ?? "no answer" }));
    throw new HttpError(502, "The audio could not be turned into text. Try again.");
  }
  return String((await res.json()).text ?? "").trim();
}
