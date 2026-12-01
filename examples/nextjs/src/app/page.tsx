import {
  analyzeAudioSegments,
  enhanceSpeech,
  probeAudio,
  splitAudioForStt,
} from "@zealakit/media-audio";
import {
  analyzeImage,
  optimizeImageForAi,
  rasterizeVector,
  runImagePipeline,
} from "@zealakit/media-image";
import {
  exportVideoAnimation,
  formatSubtitles,
  parseSubtitles,
  remapSubtitles,
  validateSubtitles,
} from "@zealakit/media-video";
import {
  buildSampleAnimationFrames,
  buildSampleWav,
  bytesToBase64,
  SAMPLE_SRT,
  SAMPLE_SVG,
} from "../lib/sample-media";
import { MediaTesterClient, type SsrReport } from "./media-tester-client";

export const dynamic = "force-dynamic";

async function runSsrSmokeChecks(): Promise<SsrReport> {
  const startedAt = Date.now();

  // 1. Image SSR: SVG -> PNG -> Pipeline (resize + WebP) -> Optimize AI + Analyze
  const svgBytes = new TextEncoder().encode(SAMPLE_SVG);
  const rasterized = await rasterizeVector(svgBytes, {
    format: "png",
    width: 320,
    worker: false,
  });
  const pipelined = await runImagePipeline(rasterized.data, {
    worker: false,
    steps: [
      { op: "orient" },
      { op: "resize", options: { width: 240, fit: "inside" } },
      {
        op: "metadata",
        policy: { stripSensitive: true, retainFields: ["orientation"] },
      },
      { op: "encode", format: "webp", quality: 82 },
    ],
  });
  const aiOptimized = await optimizeImageForAi(rasterized.data, {
    preset: "vision-low",
    worker: false,
  });
  const analysis = await analyzeImage(pipelined.data, {
    paletteMaxColors: 4,
    placeholderKind: "thumbhash",
    fingerprints: true,
    worker: false,
  });

  // 2. Video SSR: RGBA frames -> Animated WebP + Subtitles validate & remap
  const animFrames = buildSampleAnimationFrames();
  const animWebp = await exportVideoAnimation(animFrames, {
    format: "webp",
    fps: 5,
  });
  const cues = await parseSubtitles(SAMPLE_SRT);
  const validated = await validateSubtitles(cues, {
    durationMs: 5000,
    autoResolveOverlaps: true,
  });
  const remapped = await remapSubtitles(validated.resolvedCues, [
    { startMs: 1000, endMs: 4500 },
  ]);
  const vttOut = await formatSubtitles(remapped, "vtt");

  // 3. Audio SSR: Probe WAV -> Enhance Speech -> STT Split -> Segment Analysis
  const wav = buildSampleWav();
  const audioProbe = await probeAudio(wav);
  const enhanced = await enhanceSpeech(wav, { targetLufs: -16, format: "wav" });
  const stt = await splitAudioForStt(enhanced.data, {
    format: "wav",
    sampleRate: 16_000,
    channels: 1,
    maxChunkDurationMs: 1_000,
  });
  const segAnalysis = await analyzeAudioSegments(wav);

  return {
    executedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    image: {
      width: pipelined.width,
      height: pipelined.height,
      webpBytes: pipelined.byteLength,
      aiBytes: aiOptimized.byteLength,
      thumbhashBase64: analysis.placeholder.thumbhashBase64 ?? "",
      dhash64: analysis.fingerprints.dhash64,
      paletteHex: analysis.palette.map((c) => c.hex),
      previewDataUrl: `data:image/webp;base64,${bytesToBase64(pipelined.data)}`,
    },
    video: {
      animationBytes: animWebp.byteLength,
      animationFrames: animWebp.frameCount,
      animationDataUrl: `data:image/webp;base64,${bytesToBase64(animWebp.data)}`,
      remappedVtt: vttOut,
    },
    audio: {
      codec: audioProbe.codec,
      sampleRate: audioProbe.sampleRate,
      durationMs: Math.round(audioProbe.durationMs),
      enhancedLufs: Number(enhanced.measurement.integratedLufs.toFixed(2)),
      sttChunks: stt.chunks.length,
      segmentCount: segAnalysis.segments.length,
    },
  };
}

export default async function Page() {
  const ssrReport = await runSsrSmokeChecks();

  return (
    <main className="page">
      <header className="header">
        <h1>@zealakit/media — Next.js SSR + CSR Tester</h1>
        <p>
          Verifies <code>@zealakit/media-image</code>,{" "}
          <code>@zealakit/media-video</code>, and{" "}
          <code>@zealakit/media-audio</code> running both on the Node.js server
          (SSR) and directly in the browser (CSR).
        </p>
      </header>

      <MediaTesterClient ssrReport={ssrReport} />
    </main>
  );
}
