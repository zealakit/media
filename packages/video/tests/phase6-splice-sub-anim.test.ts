import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import {
  disposeVideoWorkers,
  exportVideoAnimation,
  formatSubtitles,
  parseSubtitles,
  remapSubtitles,
} from "../dist/index.js";

after(async () => {
  await disposeVideoWorkers();
});

describe("@zealakit/media-video Phase 6 subtitles & animation export", () => {
  test("[EC-MED-28][EC-MED-29] parses SRT, remaps for spliced segments, formats VTT, and exports GIF/WebP", async () => {
    const srt =
      "1\n00:00:01,000 --> 00:00:03,000\nIntro\n\n2\n00:00:05,000 --> 00:00:07,000\nMain\n\n";
    const cues = await parseSubtitles(srt, "srt");
    assert.equal(cues.length, 2);

    const remapped = await remapSubtitles(cues, [
      { startMs: 4000, endMs: 8000 },
    ]);
    assert.equal(remapped.length, 1);
    assert.equal(remapped[0]?.text, "Main");

    const vtt = await formatSubtitles(remapped, "vtt");
    assert.ok(vtt.startsWith("WEBVTT"));
    assert.ok(vtt.includes("Main"));

    const f1 = {
      index: 0,
      timestampMs: 0,
      width: 8,
      height: 8,
      format: "raw-rgba" as const,
      data: new Uint8Array(8 * 8 * 4).fill(200),
      byteLength: 8 * 8 * 4,
    };
    const f2 = {
      index: 1,
      timestampMs: 200,
      width: 8,
      height: 8,
      format: "raw-rgba" as const,
      data: new Uint8Array(8 * 8 * 4).fill(100),
      byteLength: 8 * 8 * 4,
    };

    const gif = await exportVideoAnimation([f1, f2], {
      format: "gif",
      fps: 5,
    });
    assert.equal(gif.format, "gif");
    assert.equal(gif.frameCount, 2);

    const webp = await exportVideoAnimation([f1, f2], {
      format: "webp",
      fps: 5,
    });
    assert.equal(webp.format, "webp");
    assert.equal(webp.frameCount, 2);
  });
});
