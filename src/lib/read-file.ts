import { strFromU8, unzipSync } from "fflate";
import { LIMITS } from "./types";

export const ACCEPTED_FILES = ".txt,.md,.markdown,.vtt,.srt,.docx,.pdf";
const MAX_UNPACKED = 20_000_000;
const MAX_PDF_PAGES = 100;
// Only the tags and times that captions use, so "x < 5 and y > 3" keeps its words.
const CAPTION_TAG = /<\/?(?:v|c|b|i|u|ruby|rt|lang|font)(?:[.\s][^<>]*)?>|<[\d:.]+>/gi;

/** Drops cue numbers and times from subtitles, keeps speakers, and joins lines the same person said in a row. */
export function captionsToText(captions: string): string {
  const out: { speaker: string; text: string }[] = [];
  const cues = captions.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
  for (const cue of cues) {
    const lines = cue.split("\n");
    const time = lines.findIndex((l) => l.includes("-->"));
    if (time === -1) continue;
    for (const raw of lines.slice(time + 1)) {
      const voice = raw.match(/^<v(?:\.[^\s>]*)?\s+([^>]+)>/);
      const text = raw.replace(CAPTION_TAG, "").trim();
      if (!text) continue;
      const named = voice ? null : text.match(/^([\p{L}][\p{L} .'-]{0,40}):\s+(.+)$/u);
      const speaker = (voice?.[1] ?? named?.[1] ?? "").trim();
      const said = named?.[2] ?? text;
      const last = out.at(-1);
      if (last && (speaker === last.speaker || !speaker)) last.text += ` ${said}`;
      else out.push({ speaker, text: said });
    }
  }
  return out.map((l) => (l.speaker ? `${l.speaker}: ${l.text}` : l.text)).join("\n");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

export function docxToText(bytes: Uint8Array): string {
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (f.name !== "word/document.xml") return false;
      if (f.originalSize > MAX_UNPACKED) throw new Error("This Word file is too large to read");
      return true;
    },
  });
  const xml = files["word/document.xml"];
  if (!xml) throw new Error("This is not a Word document");
  // Only text runs, tabs, line breaks and paragraph ends are read; everything else is ignored.
  const tokens = strFromU8(xml).matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br)(?:\s[^>]*)?\/>|(<\/w:p>)/g);
  let text = "";
  for (const [, run, space, paragraph] of tokens) text += run !== undefined ? decodeXml(run) : paragraph || space === "br" ? "\n" : "\t";
  return text.trim();
}

async function pdfToText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PDF_PAGES) throw new Error(`This PDF has more than ${MAX_PDF_PAGES} pages`);
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      pages.push(items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : "") : "")).join(""));
    }
    return pages.join("\n").trim();
  } finally {
    await task.destroy();
  }
}

/** Reads notes in the browser, so the file itself never leaves the user's device. Errors are written for the user. */
export async function readNotesFile(file: File): Promise<string> {
  const type = file.name.match(/\.(\w+)$/)?.[1].toLowerCase() ?? "";
  if (!ACCEPTED_FILES.split(",").includes(`.${type}`)) throw new Error("Choose a .txt, .md, .docx, .pdf, .vtt or .srt file");
  if (file.size > LIMITS.uploadBytes) throw new Error(`This file is larger than ${LIMITS.uploadBytes / 1_000_000} MB`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const startsWith = (s: string) => strFromU8(bytes.slice(0, s.length), true) === s;
  let text: string;
  if (type === "docx") {
    if (!startsWith("PK")) throw new Error("This is not a Word document");
    text = docxToText(bytes);
  } else if (type === "pdf") {
    if (!startsWith("%PDF-")) throw new Error("This is not a PDF");
    text = await pdfToText(bytes).catch((e) => {
      throw new Error(e?.name === "PasswordException" ? "This PDF is locked with a password" : e?.message?.startsWith("This PDF") ? e.message : "This PDF could not be read");
    });
  } else {
    text = new TextDecoder().decode(bytes);
    if (text.includes("\0")) throw new Error("This is not a text file");
    if (type === "vtt" || type === "srt") text = captionsToText(text);
  }
  if (!text.trim()) throw new Error("No text was found in this file. If it is a scan, paste the text instead.");
  return text.replace(/\r\n?/g, "\n");
}
