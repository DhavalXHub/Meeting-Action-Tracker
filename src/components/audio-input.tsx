"use client";
import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MAX_MINUTES, readAudio, splitAudio, toWav } from "@/lib/audio";
import { Alert, Button, Dialog } from "./ui";

/** The free speech service takes ten pieces a minute. */
const PAUSE = 6_500;
type Step =
  | { name: "ask" }
  | { name: "recording"; seconds: number }
  | { name: "writing"; done: number; of: number }
  | { name: "failed"; message: string; /** Pieces not yet turned into text. */ left: Float32Array[] };

/** Records a meeting or opens a recording, and adds what was said to the notes. */
export function AudioInput({ transcribe, disabled, onText }: { transcribe: (audio: Blob) => Promise<string>; disabled: boolean; onText: (text: string) => void }) {
  const [step, setStep] = useState<Step | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** The recording this window is about. Closing it or starting another one leaves the old one without effect. */
  const current = useRef<object | null>(null);
  const start = () => (current.current = {});

  const recording = step?.name === "recording";
  useEffect(() => {
    if (!recording) return;
    // Measured by the clock, because timers run late, above all in a tab in the background.
    const since = Date.now();
    const timer = setInterval(() => {
      const seconds = Math.floor((Date.now() - since) / 1_000);
      if (seconds >= MAX_MINUTES * 60 && recorder.current?.state === "recording") recorder.current.stop();
      else setStep((s) => (s?.name === "recording" ? { ...s, seconds } : s));
    }, 500);
    return () => clearInterval(timer);
  }, [recording]);
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((t) => t.stop()), []);

  const write = async (job: object, pieces: Float32Array[]) => {
    for (let i = 0; i < pieces.length; i++) {
      setStep({ name: "writing", done: i, of: pieces.length });
      try {
        const [text] = await Promise.all([transcribe(toWav(pieces[i])), i < pieces.length - 1 && new Promise((resolve) => setTimeout(resolve, PAUSE))]);
        if (current.current !== job) return;
        if (text) onText(text);
      } catch (e) {
        if (current.current === job) setStep({ name: "failed", message: e instanceof Error ? e.message : "That did not work.", left: pieces.slice(i) });
        return;
      }
    }
    setStep(null);
  };
  const open = async (file: Blob) => {
    const job = start();
    setStep({ name: "writing", done: 0, of: 0 });
    try {
      const pieces = splitAudio(await readAudio(file));
      if (pieces.length === 0) throw new Error("This recording is silent.");
      if (current.current === job) await write(job, pieces);
    } catch (e) {
      if (current.current === job) setStep({ name: "failed", message: e instanceof Error ? e.message : "That did not work.", left: [] });
    }
  };
  const record = async () => {
    const job = start();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Closed while the browser was asking for permission.
      if (current.current !== job) return stream.getTracks().forEach((t) => t.stop());
      const parts: Blob[] = [];
      const next = new MediaRecorder(stream);
      next.ondataavailable = (e) => parts.push(e.data);
      next.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (current.current === job) void open(new Blob(parts, { type: next.mimeType }));
      };
      next.start(1_000);
      recorder.current = next;
      setStep({ name: "recording", seconds: 0 });
    } catch {
      if (current.current === job) setStep({ name: "failed", message: "The microphone is not available. Allow it in your browser, or open a recording instead.", left: [] });
    }
  };
  const close = () => {
    current.current = null;
    if (recorder.current?.state === "recording") recorder.current.stop();
    setStep(null);
  };

  return (
    <>
      <Button variant="secondary" disabled={disabled} onClick={() => setStep({ name: "ask" })}>
        <Mic size={16} /> Use audio
      </Button>
      <input
        ref={fileInput}
        type="file"
        aria-label="Recording"
        accept="audio/*,video/mp4,video/webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void open(file);
        }}
      />
      {step && (
        <Dialog title="Use audio" onClose={close}>
          {step.name === "ask" && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "record") void record();
                else fileInput.current?.click();
              }}
            >
              <p>Up to {MAX_MINUTES} minutes. The sound is sent to Groq, which turns it into text. This app does not keep the recording.</p>
              <label className="flex items-start gap-2.5">
                <input type="checkbox" required className="mt-0.5 size-4 accent-ink" />
                Everyone being recorded knows about it and agrees.
              </label>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="submit" value="file" variant="secondary">
                  Open a recording
                </Button>
                <Button type="submit" value="record">
                  Start recording
                </Button>
              </div>
            </form>
          )}
          {step.name === "recording" && (
            <div className="space-y-4">
              <p className="text-base">
                Recording: {Math.floor(step.seconds / 60)}:{String(step.seconds % 60).padStart(2, "0")}
              </p>
              <p className="text-muted">Keep this tab open. Closing this window throws the recording away.</p>
              <div className="flex justify-end">
                <Button onClick={() => recorder.current?.stop()}>
                  <Square size={14} /> Stop and write it down
                </Button>
              </div>
            </div>
          )}
          {step.name === "writing" && (
            <p role="status">{step.of === 0 ? "Reading the recording" : `Writing it down: part ${step.done + 1} of ${step.of}. The text is added to your notes as it arrives.`}</p>
          )}
          {step.name === "failed" && (
            <div className="space-y-4">
              <Alert>{step.message}</Alert>
              {step.left.length > 0 && <p>What was written so far is in your notes. The rest is still here, so you can try again.</p>}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={close}>
                  Close
                </Button>
                <Button onClick={() => (step.left.length ? void write(start(), step.left) : setStep({ name: "ask" }))}>Try again</Button>
              </div>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}
