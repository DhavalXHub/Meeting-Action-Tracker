import { test } from "node:test";
import assert from "node:assert/strict";
import { RATE, splitAudio, tooLong, toWav } from "../src/lib/audio";

const sound = (seconds: number) => Float32Array.from({ length: seconds * RATE }, (_, i) => Math.sin(i / 10) / 2);

test("a long recording is cut where it is quiet, and nothing is lost", () => {
  const samples = sound(150);
  samples.fill(0, 108 * RATE, 109 * RATE);
  const pieces = splitAudio(samples);
  assert.equal(pieces.length, 2);
  const cut = pieces[0].length / RATE;
  assert.ok(cut >= 108 && cut <= 109, `cut at ${cut}`);
  assert.equal(pieces[0].length + pieces[1].length, samples.length);
});

test("every piece fits in one request, and silence is not sent", () => {
  assert.ok(splitAudio(sound(400)).every((p) => toWav(p).size < 4_000_000));
  assert.deepEqual(splitAudio(new Float32Array(RATE)), []);
});

test("pieces are valid WAV files", async () => {
  const bytes = new DataView(await toWav(Float32Array.from([0, 1, -1, 2])).arrayBuffer());
  const text = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => bytes.getUint8(at + i)));
  assert.deepEqual([text(0), text(8), text(36), bytes.getUint32(24, true), bytes.getUint32(40, true)], ["RIFF", "WAVE", "data", RATE, 8]);
  assert.deepEqual([44, 46, 48, 50].map((at) => bytes.getInt16(at, true)), [0, 32767, -32767, 32767]);
});

test("a recording that stopped at the limit is accepted, a much longer file is not", () => {
  assert.deepEqual([tooLong(1_800.4), tooLong(1_860), tooLong(1_920)], [false, false, true]);
});
