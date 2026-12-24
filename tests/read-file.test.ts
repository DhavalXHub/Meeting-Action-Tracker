import { test } from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import { captionsToText, docxToText, readNotesFile } from "../src/lib/read-file";

test("WebVTT keeps speakers and drops times", () => {
  const vtt = "WEBVTT\n\nNOTE made by a tool\n\n1\n00:00:01.000 --> 00:00:03.000\n<v Rahul>I will send the budget\n\n00:00:03.000 --> 00:00:04.000\n<v Rahul>by Friday.\n\n00:00:05.000 --> 00:00:06.000\n<v Priya>Thanks.";
  assert.equal(captionsToText(vtt), "Rahul: I will send the budget by Friday.\nPriya: Thanks.");
});

test("SRT with Windows line ends and named speakers", () => {
  assert.equal(captionsToText("1\r\n00:00:01,000 --> 00:00:02,000\r\nRahul: Hello\r\n\r\n2\r\n00:00:02,000 --> 00:00:03,000\r\nthere"), "Rahul: Hello there");
});

test("caption tags go, but signs in ordinary sentences stay", () => {
  const vtt = 'WEBVTT\n\n00:01.000 --> 00:02.000\n<v Rahul>I will <b>retry</b> <00:01.500><c.loud>if x < 5 and y > 3</c>';
  assert.equal(captionsToText(vtt), "Rahul: I will retry if x < 5 and y > 3");
  assert.equal(captionsToText('1\n00:00:01,000 --> 00:00:02,000\n<font color="red">Call <i>Priya</i></font>'), "Call Priya");
});

const docx = (xml: string) => zipSync({ "word/document.xml": strToU8(xml), "word/other.xml": strToU8("ignored") });

test("Word text keeps paragraphs and decodes characters", () => {
  assert.equal(docxToText(docx('<w:p><w:r><w:t xml:space="preserve">Rahul &amp; Priya </w:t><w:t>will call</w:t></w:r></w:p><w:p><w:r><w:t>Done&#33;</w:t></w:r></w:p>')), "Rahul & Priya will call\nDone!");
});

test("files that are not what they claim are refused", async () => {
  await assert.rejects(readNotesFile(new File(["hello"], "a.docx")), /not a Word document/);
  await assert.rejects(readNotesFile(new File(["hello"], "a.pdf")), /not a PDF/);
  await assert.rejects(readNotesFile(new File(["MZ"], "a.exe")), /Choose a/);
  await assert.rejects(readNotesFile(new File(["a\0b"], "a.txt")), /not a text file/);
  await assert.rejects(readNotesFile(new File(["  "], "a.txt")), /No text/);
  await assert.rejects(readNotesFile(new File([new Uint8Array(5_000_001)], "a.txt")), /larger than 5 MB/);
  assert.equal(await readNotesFile(new File(["a\r\nb"], "a.MD")), "a\nb");
});

test("a Word file that unpacks to an enormous size is refused", () => {
  assert.throws(() => docxToText(zipSync({ "word/document.xml": new Uint8Array(20_000_001) })), /too large/);
});
