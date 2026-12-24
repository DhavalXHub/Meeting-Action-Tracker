/** Speech needs no more than this, and it keeps each piece small. */
export const RATE = 16_000;
/** A piece of this length stays under the 4 MB one request may hold. */
const PIECE_SECONDS = 115;
const LOOK_BACK_SECONDS = 15;
export const MAX_MINUTES = 30;
/** A recording stopped at the limit is always slightly longer than it. */
export const tooLong = (seconds: number) => seconds > (MAX_MINUTES + 1.5) * 60;

const loudness = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / (samples.length || 1));

/** Cuts a recording at the quietest moment before each limit, so words are not cut in half. Silent pieces are left out. */
export function splitAudio(samples: Float32Array, pieceSeconds = PIECE_SECONDS): Float32Array[] {
  const size = pieceSeconds * RATE;
  const step = RATE / 5;
  const pieces: Float32Array[] = [];
  let at = 0;
  while (samples.length - at > size) {
    let cut = at + size;
    let quietest = Infinity;
    for (let from = at + size - LOOK_BACK_SECONDS * RATE; from + step <= at + size; from += step) {
      const level = loudness(samples.subarray(from, from + step));
      if (level < quietest) {
        quietest = level;
        cut = from + step / 2;
      }
    }
    pieces.push(samples.subarray(at, cut));
    at = cut;
  }
  pieces.push(samples.subarray(at));
  // Speech models invent words for silence, so silence is never sent.
  return pieces.filter((p) => loudness(p) > 0.001);
}

/** A plain 16-bit mono WAV file. */
export function toWav(samples: Float32Array): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x)) * 32_767), true));
  return new Blob([view], { type: "audio/wav" });
}

/** Reads any audio the browser can play, as one channel at the rate above. */
export async function readAudio(file: Blob): Promise<Float32Array> {
  if (file.size > 100_000_000) throw new Error("This recording is over 100 MB. Use a shorter one.");
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer()).catch(() => {
    throw new Error("Your browser cannot read this audio file. Try an MP3, M4A or WAV file.");
  });
  if (tooLong(audio.duration)) throw new Error(`This recording is longer than ${MAX_MINUTES} minutes, which is all the free limit allows. Use a shorter one.`);
  const mixed = audio.getChannelData(0).slice();
  for (let c = 1; c < audio.numberOfChannels; c++) audio.getChannelData(c).forEach((x, i) => (mixed[i] += x));
  return mixed.map((x) => x / audio.numberOfChannels);
}
