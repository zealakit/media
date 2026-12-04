import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import {
  MediaError,
  disposeVideoWorkers,
  registerVideoCodecAdapter,
} from "../dist/index.js";
import {
  accurateTrimWithAdapterOrFallback,
  decodeFramesWithAdapterOrWebCodecs,
} from "../dist/webcodecs.js";

after(async () => {
  registerVideoCodecAdapter(null);
  await disposeVideoWorkers();
});

const SAMPLE_PROBE = {
  container: "mp4" as const,
  mimeType: "video/mp4",
  durationMs: 1000,
  width: 320,
  height: 240,
  fps: 30,
  isHdr: false,
  isFragmented: false,
  hasMoovAtEof: false,
  byteLength: 1024,
  videoTracks: [
    {
      index: 0,
      codec: "avc1",
      width: 320,
      height: 240,
      fps: 30,
      sampleCount: 30,
    },
  ],
  audioTracks: [],
  chapters: [],
};

describe("@zealakit/media-video WebCodecs hardening", () => {
  test("[TEST-MD-04] decodeFramesWithAdapterOrWebCodecs throws MD3004 instead of returning []", async () => {
    const prevDecoder = (globalThis as { VideoDecoder?: unknown }).VideoDecoder;
    (globalThis as { VideoDecoder: unknown }).VideoDecoder = {
      isConfigSupported: async () => ({ supported: true }),
    };
    try {
      await assert.rejects(
        () =>
          decodeFramesWithAdapterOrWebCodecs(
            new Uint8Array(16),
            SAMPLE_PROBE,
            { strategy: "uniform", count: 2 },
          ),
        (err: unknown) =>
          err instanceof MediaError && err.code === "MD3004_WEBCODECS_UNAVAILABLE",
      );
    } finally {
      (globalThis as { VideoDecoder?: unknown }).VideoDecoder = prevDecoder;
    }
  });

  test("[TEST-MD-04] accurateTrimWithAdapterOrFallback does not silently fall back when fallbackToKeyframe is false/undefined", async () => {
    const prevDecoder = (globalThis as { VideoDecoder?: unknown }).VideoDecoder;
    const prevEncoder = (globalThis as { VideoEncoder?: unknown }).VideoEncoder;
    (globalThis as { VideoDecoder: unknown }).VideoDecoder = {
      isConfigSupported: async () => ({ supported: true }),
    };
    (globalThis as { VideoEncoder: unknown }).VideoEncoder = function () {};
    let fallbackCalled = false;
    const fallback = async () => {
      fallbackCalled = true;
      return {
        data: new Uint8Array([1, 2, 3]),
        mimeType: "video/mp4",
        modeUsed: "keyframe" as const,
        startMs: 0,
        endMs: 1000,
        durationMs: 1000,
        byteLength: 3,
      };
    };

    try {
      await assert.rejects(
        () =>
          accurateTrimWithAdapterOrFallback(
            new Uint8Array(16),
            SAMPLE_PROBE,
            { startMs: 100, endMs: 500, mode: "accurate", fallbackToKeyframe: false },
            fallback,
          ),
        (err: unknown) =>
          err instanceof MediaError && err.code === "MD3004_WEBCODECS_UNAVAILABLE",
      );
      assert.equal(fallbackCalled, false);

      const ok = await accurateTrimWithAdapterOrFallback(
        new Uint8Array(16),
        SAMPLE_PROBE,
        { startMs: 100, endMs: 500, mode: "accurate", fallbackToKeyframe: true },
        fallback,
      );
      assert.equal(fallbackCalled, true);
      assert.equal(ok.modeUsed, "keyframe");
    } finally {
      (globalThis as { VideoDecoder?: unknown }).VideoDecoder = prevDecoder;
      (globalThis as { VideoEncoder?: unknown }).VideoEncoder = prevEncoder;
    }
  });
});
