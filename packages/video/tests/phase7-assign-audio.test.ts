import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, describe, test } from "node:test";

import {
  MediaError,
  assignAudioToVideo,
  demuxAudioTrack,
  disposeVideoWorkers,
  probeVideo,
  registerVideoCodecAdapter,
} from "../dist/index.js";
import {
  VIDEO_TOOL_DEFINITIONS,
  createMediaToolExecutor,
} from "../dist/tools/index.js";

after(async () => {
  registerVideoCodecAdapter(null);
  await disposeVideoWorkers();
});

const SAMPLE_VIDEO = path.resolve(
  process.cwd(),
  "../../../_sample/sample_video.mp4",
);
const SAMPLE_AUDIO = path.resolve(
  process.cwd(),
  "../../../_sample/sample_audio.mp4",
);

function u32be(v: number): number[] {
  return [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
}

function makeBox(type: string, body: number[]): number[] {
  const len = 8 + body.length;
  return [
    ...u32be(len),
    type.charCodeAt(0),
    type.charCodeAt(1),
    type.charCodeAt(2),
    type.charCodeAt(3),
    ...body,
  ];
}

const zeros = (n: number): number[] => Array.from({ length: n }, () => 0);

function makeSyntheticMp4(withAudio: boolean): Uint8Array {
  const mvhd = makeBox("mvhd", [
    ...zeros(12),
    ...u32be(1000),
    ...u32be(1000),
    ...zeros(72),
  ]);
  const tkhdV = makeBox("tkhd", [
    0,
    0,
    0,
    3,
    ...zeros(8),
    ...u32be(1),
    0,
    0,
    0,
    0,
    ...u32be(1000),
    ...zeros(52),
    ...u32be(320 << 16),
    ...u32be(240 << 16),
  ]);
  const mdhdV = makeBox("mdhd", [
    ...zeros(12),
    ...u32be(1000),
    ...u32be(1000),
    0,
    0,
    0,
    0,
  ]);
  const hdlrV = makeBox("hdlr", [
    ...zeros(8),
    0x76,
    0x69,
    0x64,
    0x65,
    ...zeros(12),
  ]);
  const stsdV = makeBox("stsd", [
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    ...makeBox("avc1", zeros(78)),
  ]);
  const sttsV = makeBox("stts", [
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    ...u32be(1),
    ...u32be(1000),
  ]);
  const stscV = makeBox("stsc", [
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    ...u32be(1),
    ...u32be(1),
    ...u32be(1),
  ]);
  const stszV = makeBox("stsz", [
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    ...u32be(1),
    ...u32be(16),
  ]);
  const stssV = makeBox("stss", [0, 0, 0, 0, 0, 0, 0, 1, ...u32be(1)]);
  const stblV = makeBox("stbl", [
    ...stsdV,
    ...sttsV,
    ...stscV,
    ...stszV,
    ...stssV,
  ]);
  const minfV = makeBox("minf", [...makeBox("dinf", []), ...stblV]);
  const trakV = makeBox("trak", [
    ...tkhdV,
    ...makeBox("mdia", [...mdhdV, ...hdlrV, ...minfV]),
  ]);

  const tracks = [...trakV];
  if (withAudio) {
    const tkhdA = makeBox("tkhd", [
      0,
      0,
      0,
      3,
      ...zeros(8),
      ...u32be(2),
      0,
      0,
      0,
      0,
      ...u32be(1000),
      ...zeros(60),
    ]);
    const mdhdA = makeBox("mdhd", [
      ...zeros(12),
      ...u32be(48000),
      ...u32be(48000),
      0,
      0,
      0,
      0,
    ]);
    const hdlrA = makeBox("hdlr", [
      ...zeros(8),
      0x73,
      0x6f,
      0x75,
      0x6e,
      ...zeros(12),
    ]);
    const mp4a = makeBox("mp4a", [
      ...zeros(16),
      0,
      2,
      0,
      16,
      0,
      0,
      0,
      0,
      ...u32be(48000 << 16),
    ]);
    const stsdA = makeBox("stsd", [0, 0, 0, 0, 0, 0, 0, 1, ...mp4a]);
    const sttsA = makeBox("stts", [
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      1,
      ...u32be(1),
      ...u32be(48000),
    ]);
    const stscA = makeBox("stsc", [
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      1,
      ...u32be(1),
      ...u32be(1),
      ...u32be(1),
    ]);
    const stszA = makeBox("stsz", [
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      ...u32be(1),
      ...u32be(8),
    ]);
    const stblA = makeBox("stbl", [...stsdA, ...sttsA, ...stscA, ...stszA]);
    const minfA = makeBox("minf", [...makeBox("dinf", []), ...stblA]);
    const trakA = makeBox("trak", [
      ...tkhdA,
      ...makeBox("mdia", [...mdhdA, ...hdlrA, ...minfA]),
    ]);
    tracks.push(...trakA);
  }
  const ftyp = makeBox(
    "ftyp",
    [0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0, 0x69, 0x73, 0x6f, 0x6d],
  );
  const mdat = makeBox(
    "mdat",
    Array.from({ length: 32 }, () => 0xab),
  );
  const moov = makeBox("moov", [...mvhd, ...tracks]);
  return Uint8Array.from([...ftyp, ...moov, ...mdat]);
}

function getFixtures(): { readonly vid: Uint8Array; readonly aud: Uint8Array } {
  if (existsSync(SAMPLE_VIDEO) && existsSync(SAMPLE_AUDIO)) {
    return {
      vid: new Uint8Array(readFileSync(SAMPLE_VIDEO)),
      aud: new Uint8Array(readFileSync(SAMPLE_AUDIO)),
    };
  }
  return {
    vid: makeSyntheticMp4(true),
    aud: makeSyntheticMp4(true),
  };
}

function buildAdtsSample(frames: number): Uint8Array {
  const frameLen = 15;
  const out = new Uint8Array(frames * frameLen);
  for (let i = 0; i < frames; i += 1) {
    const off = i * frameLen;
    out[off] = 0xff;
    out[off + 1] = 0xf1;
    out[off + 2] = (1 << 6) | (3 << 2);
    out[off + 3] = (2 << 6) | ((frameLen >> 11) & 0x03);
    out[off + 4] = (frameLen >> 3) & 0xff;
    out[off + 5] = ((frameLen & 0x07) << 5) | 0x1f;
    out[off + 6] = 0xfc;
    out.fill(0x42, off + 7, off + frameLen);
  }
  return out;
}

describe("@zealakit/media-video assignAudioToVideo", () => {
  test("[MD-VID-11][EC-MED-34] replace, add, fit modes, ADTS AAC, offset elst, and track_id uniqueness", async () => {
    const { vid: vidBytes, aud: audBytes } = getFixtures();

    const replaced = await assignAudioToVideo(vidBytes, audBytes, {
      mode: "replace",
      fit: "trim-audio",
      language: "eng",
    });
    assert.equal(replaced.container, "mp4");
    assert.equal(replaced.audioTrackCount, 1);
    const probedReplace = await probeVideo(replaced.data);
    assert.equal(probedReplace.hasVideo, true);
    assert.equal(probedReplace.hasAudio, true);
    assert.equal(probedReplace.videoTracks[0]?.trackId, 1);
    assert.equal(probedReplace.audioTracks[0]?.trackId, 2);

    const added = await assignAudioToVideo(replaced.data, audBytes, {
      mode: "add",
      fit: "loop-audio",
      audioOffsetMs: 500,
    });
    assert.equal(added.audioTrackCount, 2);
    assert.ok(
      added.durationMs <= replaced.videoDurationMs + 50,
      `Expected loop-audio duration (${added.durationMs}) <= videoDurationMs (${replaced.videoDurationMs}) + 50`,
    );
    const probedAdd = await probeVideo(added.data);
    assert.equal(probedAdd.audioTracks.length, 2);
    assert.equal(probedAdd.audioTracks[0]?.trackId, 2);
    assert.equal(probedAdd.audioTracks[1]?.trackId, 3);

    const demuxed = await demuxAudioTrack(replaced.data, { trackIndex: 0 });
    assert.ok(demuxed.byteLength > 0);

    const adtsMuxed = await assignAudioToVideo(vidBytes, buildAdtsSample(25), {
      mode: "replace",
      fit: "shortest",
    });
    assert.equal(adtsMuxed.audioCodec, "mp4a");
    assert.ok(adtsMuxed.durationMs > 0);
  });

  test("[MD-VID-11][EC-MED-35] WAV fallback MD3004, adapter encodeAudioToM4a hook, MD3009 bounds, and tool execution", async () => {
    const { vid: vidBytes, aud: audBytes } = getFixtures();
    const wavHeader = Uint8Array.from([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
      0x66, 0x6d, 0x74, 0x20,
    ]);

    registerVideoCodecAdapter(null);
    await assert.rejects(
      () => assignAudioToVideo(vidBytes, wavHeader),
      (err: unknown) =>
        err instanceof MediaError &&
        err.code === "MD3004_WEBCODECS_UNAVAILABLE",
    );

    registerVideoCodecAdapter({
      decodeFrames: async () => [],
      encodeAudioToM4a: async () => buildAdtsSample(15),
    });
    const viaAdapter = await assignAudioToVideo(vidBytes, wavHeader);
    assert.equal(viaAdapter.audioTrackCount, 1);
    registerVideoCodecAdapter(null);

    await assert.rejects(
      () =>
        assignAudioToVideo(vidBytes, audBytes, {
          audioStartMs: 999_999,
        }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD3009_AUDIO_ASSIGN_INVALID",
    );

    await assert.rejects(
      () =>
        assignAudioToVideo(vidBytes, audBytes, {
          fit: "trim-audio",
          audioOffsetMs: 999_999,
        }),
      (err: unknown) =>
        err instanceof MediaError && err.code === "MD3009_AUDIO_ASSIGN_INVALID",
    );

    assert.equal(VIDEO_TOOL_DEFINITIONS.length, 9);
    const store = new Map<string, Uint8Array>([
      ["vid-1", vidBytes],
      ["aud-1", audBytes],
    ]);
    const exec = createMediaToolExecutor({
      getBytes: async (ref) => {
        const b = store.get(ref);
        if (!b) throw new Error(`Missing ${ref}`);
        return b;
      },
      putBytes: async (b) => {
        const id = `out-${store.size + 1}`;
        store.set(id, b);
        return id;
      },
    });
    const toolRes = await exec("media_video_assign_audio", {
      videoFileRef: "vid-1",
      audioFileRef: "aud-1",
      mode: "replace",
      fit: "trim-audio",
    });
    assert.equal(toolRes.ok, true);
  });
});
