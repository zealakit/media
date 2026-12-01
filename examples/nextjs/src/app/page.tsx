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

async function runImageSsrCheck(): Promise<SsrReport["image"]> {
  const svgBytes = new TextEncoder().encode(SAMPLE_SVG);
  const rasterized = await rasterizeVector(svgBytes, {
    format: "png",
    width: 320,
    worker: false,
  });
  const [pipelined, aiOptimized] = await Promise.all([
    runImagePipeline(rasterized.data, {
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
    }),
    optimizeImageForAi(rasterized.data, {
      preset: "vision-low",
      worker: false,
    }),
  ]);
  const analysis = await analyzeImage(pipelined.data, {
    paletteMaxColors: 4,
    placeholderKind: "thumbhash",
    fingerprints: true,
    worker: false,
  });
  return {
    width: pipelined.width,
    height: pipelined.height,
    webpBytes: pipelined.byteLength,
    aiBytes: aiOptimized.byteLength,
    thumbhashBase64: analysis.placeholder.thumbhashBase64 ?? "",
    dhash64: analysis.fingerprints.dhash64,
    paletteHex: analysis.palette.map((c) => c.hex),
    previewDataUrl: `data:image/webp;base64,${bytesToBase64(pipelined.data)}`,
  };
}

async function runVideoSsrCheck(): Promise<SsrReport["video"]> {
  const animFrames = buildSampleAnimationFrames();
  const [animWebp, cues] = await Promise.all([
    exportVideoAnimation(animFrames, {
      format: "webp",
      fps: 5,
    }),
    parseSubtitles(SAMPLE_SRT),
  ]);
  const validated = await validateSubtitles(cues, {
    durationMs: 5000,
    autoResolveOverlaps: true,
  });
  const remapped = await remapSubtitles(validated.resolvedCues, [
    { startMs: 1000, endMs: 4500 },
  ]);
  const vttOut = await formatSubtitles(remapped, "vtt");
  return {
    animationBytes: animWebp.byteLength,
    animationFrames: animWebp.frameCount,
    animationDataUrl: `data:image/webp;base64,${bytesToBase64(animWebp.data)}`,
    remappedVtt: vttOut,
  };
}

async function runAudioSsrCheck(): Promise<SsrReport["audio"]> {
  const wav = buildSampleWav();
  const [audioProbe, enhanced, segAnalysis] = await Promise.all([
    probeAudio(wav),
    enhanceSpeech(wav, { targetLufs: -16, format: "wav" }),
    analyzeAudioSegments(wav),
  ]);
  const stt = await splitAudioForStt(enhanced.data, {
    format: "wav",
    sampleRate: 16_000,
    channels: 1,
    maxChunkDurationMs: 1_000,
  });
  return {
    codec: audioProbe.codec,
    sampleRate: audioProbe.sampleRate,
    durationMs: Math.round(audioProbe.durationMs),
    enhancedLufs: Number(enhanced.measurement.integratedLufs.toFixed(2)),
    sttChunks: stt.chunks.length,
    segmentCount: segAnalysis.segments.length,
  };
}

async function runSsrSmokeChecks(): Promise<SsrReport> {
  const startedAt = Date.now();
  const [image, video, audio] = await Promise.all([
    runImageSsrCheck(),
    runVideoSsrCheck(),
    runAudioSsrCheck(),
  ]);

  return {
    executedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    image,
    video,
    audio,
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
