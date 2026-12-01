"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  analyzeAudioSegments,
  computeWaveformPeaks,
  configureAudioRuntime,
  enhanceSpeech,
  initAudioWasm,
  probeAudio,
  splitAudioForStt,
} from "@zealakit/media-audio";
import {
  analyzeImage,
  configureImageRuntime,
  initImageSvgWasm,
  initImageWasm,
  optimizeImageForAi,
  probeImage,
  rasterizeVector,
  runImagePipeline,
} from "@zealakit/media-image";
import {
  configureVideoRuntime,
  exportVideoAnimation,
  formatSubtitles,
  initVideoWasm,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
} from "@zealakit/media-video";
import {
  buildSampleAnimationFrames,
  buildSampleWav,
  bytesToBase64,
  SAMPLE_SRT,
  SAMPLE_SVG,
} from "../lib/sample-media";

export type SsrReport = {
  readonly executedAt: string;
  readonly elapsedMs: number;
  readonly image: {
    readonly width: number;
    readonly height: number;
    readonly webpBytes: number;
    readonly aiBytes: number;
    readonly thumbhashBase64: string;
    readonly dhash64: string;
    readonly paletteHex: readonly string[];
    readonly previewDataUrl: string;
  };
  readonly video: {
    readonly animationBytes: number;
    readonly animationFrames: number;
    readonly animationDataUrl: string;
    readonly remappedVtt: string;
  };
  readonly audio: {
    readonly codec: string;
    readonly sampleRate: number;
    readonly durationMs: number;
    readonly enhancedLufs: number;
    readonly sttChunks: number;
    readonly segmentCount: number;
  };
};

type CsrReport = {
  readonly elapsedMs: number;
  readonly imageInfo: string;
  readonly imageUrl: string;
  readonly paletteHex: readonly string[];
  readonly videoInfo: string;
  readonly animUrl: string;
  readonly audioInfo: string;
  readonly peaks: readonly number[];
};

const MAX_CLIENT_FILE_BYTES = 50 * 1024 * 1024;

export function MediaTesterClient({
  ssrReport,
}: {
  readonly ssrReport: SsrReport;
}) {
  const [csrReport, setCsrReport] = useState<CsrReport | null>(null);
  const [uploadSummary, setUploadSummary] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const wasmInitPromiseRef = useRef<Promise<void> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const ensureClientWasm = useCallback(async () => {
    if (!wasmInitPromiseRef.current) {
      configureImageRuntime({ worker: false });
      configureVideoRuntime({ worker: false });
      configureAudioRuntime({ worker: false });
      wasmInitPromiseRef.current = Promise.all([
        initImageWasm("/api/wasm?name=image"),
        initImageSvgWasm("/api/wasm?name=image-svg"),
        initVideoWasm("/api/wasm?name=video"),
        initAudioWasm("/api/wasm?name=audio"),
      ])
        .then(() => undefined)
        .catch((err) => {
          wasmInitPromiseRef.current = null;
          throw err;
        });
    }
    await wasmInitPromiseRef.current;
  }, []);

  const runCsrSuite = useCallback(async () => {
    setBusy(true);
    setErrorMsg("");
    const startedAt = performance.now();
    try {
      await ensureClientWasm();

      // 1. CSR Image
      const svgBytes = new TextEncoder().encode(SAMPLE_SVG);
      const raster = await rasterizeVector(svgBytes, {
        format: "png",
        width: 280,
      });
      const pipe = await runImagePipeline(raster.data, {
        steps: [
          { op: "resize", options: { width: 220, fit: "inside" } },
          { op: "encode", format: "webp", quality: 82 },
        ],
      });
      const ai = await optimizeImageForAi(raster.data, {
        preset: "vision-low",
      });
      const analysis = await analyzeImage(pipe.data, {
        paletteMaxColors: 4,
        placeholderKind: "thumbhash",
        fingerprints: true,
      });

      // 2. CSR Video
      const anim = await exportVideoAnimation(buildSampleAnimationFrames(), {
        format: "webp",
        fps: 5,
      });
      const cues = await parseSubtitles(SAMPLE_SRT);
      const remapped = await remapSubtitles(cues, [
        { startMs: 1000, endMs: 4500 },
      ]);
      const vtt = await formatSubtitles(remapped, "vtt");

      // 3. CSR Audio
      const wav = buildSampleWav();
      const probed = await probeAudio(wav);
      const enhanced = await enhanceSpeech(wav, {
        targetLufs: -16,
        format: "wav",
      });
      const stt = await splitAudioForStt(enhanced.data, {
        format: "wav",
        sampleRate: 16_000,
        channels: 1,
        maxChunkDurationMs: 1_000,
      });
      const segs = await analyzeAudioSegments(wav);
      const peaks = await computeWaveformPeaks(wav, { buckets: 64 });

      setCsrReport({
        elapsedMs: Math.round(performance.now() - startedAt),
        imageInfo: `${pipe.width}x${pipe.height} WebP (${pipe.byteLength} B), AI=${ai.byteLength} B, dhash=${analysis.fingerprints.dhash64}`,
        imageUrl: `data:image/webp;base64,${bytesToBase64(pipe.data)}`,
        paletteHex: analysis.palette.map((p) => p.hex),
        videoInfo: `Animated WebP ${anim.byteLength} B (${anim.frameCount} frames), VTT lines=${vtt.split("\n").length}`,
        animUrl: `data:image/webp;base64,${bytesToBase64(anim.data)}`,
        audioInfo: `${probed.codec} ${probed.sampleRate}Hz, ${stt.chunks.length} STT chunks, ${segs.segments.length} segments`,
        peaks: Array.from(peaks.rms),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [ensureClientWasm]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !csrReport) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#38bdf8";
    const barW = w / Math.max(1, csrReport.peaks.length);
    for (let i = 0; i < csrReport.peaks.length; i += 1) {
      const amp = Math.min(1, Math.max(0.05, csrReport.peaks[i] ?? 0));
      const barH = amp * (h - 8);
      ctx.fillRect(i * barW, (h - barH) / 2, Math.max(2, barW - 1.5), barH);
    }
  }, [csrReport]);

  const handleFileUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > MAX_CLIENT_FILE_BYTES) {
        setErrorMsg(
          `File too large (${file.size} bytes). Max allowed is ${MAX_CLIENT_FILE_BYTES} bytes.`,
        );
        return;
      }
      setBusy(true);
      setErrorMsg("");
      try {
        await ensureClientWasm();
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (file.type === "image/svg+xml" || file.name.endsWith(".svg")) {
          const res = await rasterizeVector(bytes, {
            format: "webp",
            width: 512,
          });
          setUploadSummary(
            `CSR SVG -> WebP: ${res.width}x${res.height} (${res.byteLength} B)`,
          );
        } else if (file.type.startsWith("image/")) {
          const info = await probeImage(bytes);
          const ai = await optimizeImageForAi(bytes, { preset: "vision-high" });
          setUploadSummary(
            `CSR Image: ${info.width}x${info.height} ${info.format} -> AI WebP ${ai.byteLength} B`,
          );
        } else if (file.type.startsWith("video/")) {
          const info = await probeVideo(bytes);
          setUploadSummary(
            `CSR Video: ${info.container} ${info.width}x${info.height} @ ${info.fps}fps (${Math.round(info.durationMs)}ms)`,
          );
        } else if (file.type.startsWith("audio/")) {
          const info = await probeAudio(bytes);
          setUploadSummary(
            `CSR Audio: ${info.codec} ${info.sampleRate}Hz ${info.channels}ch (${Math.round(info.durationMs)}ms)`,
          );
        } else {
          setUploadSummary(`Unsupported file type: ${file.type || file.name}`);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [ensureClientWasm],
  );

  return (
    <>
      <section className="card">
        <h2>
          Server-Side Rendering (SSR) Report
          <span className="badge">SSR OK · {ssrReport.elapsedMs} ms</span>
        </h2>
        <div className="grid">
          <div>
            <strong>@zealakit/media-image</strong>
            <p>
              {ssrReport.image.width}x{ssrReport.image.height} WebP (
              {ssrReport.image.webpBytes} B) · AI preset:{" "}
              {ssrReport.image.aiBytes} B
            </p>
            <img
              src={ssrReport.image.previewDataUrl}
              alt="SSR rasterized WebP"
              className="preview-img"
            />
            <div className="swatches">
              {ssrReport.image.paletteHex.map((hex) => (
                <span key={hex} className="swatch">
                  <span className="swatch-dot" style={{ background: hex }} />
                  {hex}
                </span>
              ))}
            </div>
            <pre>{`thumbhash: ${ssrReport.image.thumbhashBase64}\ndhash64:   ${ssrReport.image.dhash64}`}</pre>
          </div>

          <div>
            <strong>@zealakit/media-video</strong>
            <p>
              Animated WebP: {ssrReport.video.animationBytes} B (
              {ssrReport.video.animationFrames} frames)
            </p>
            <img
              src={ssrReport.video.animationDataUrl}
              alt="SSR animated WebP"
              className="preview-img"
            />
            <pre>{ssrReport.video.remappedVtt}</pre>
          </div>

          <div>
            <strong>@zealakit/media-audio</strong>
            <pre>{JSON.stringify(ssrReport.audio, null, 2)}</pre>
          </div>
        </div>
      </section>

      <section className="card" style={{ marginTop: "1rem" }}>
        <h2>
          Client-Side Rendering (CSR) Playground
          {csrReport ? (
            <span className="badge">CSR OK · {csrReport.elapsedMs} ms</span>
          ) : null}
        </h2>
        <div className="actions">
          <button type="button" onClick={runCsrSuite} disabled={busy}>
            {busy ? "Running Wasm in Browser..." : "Run All CSR Tests"}
          </button>
          <label>
            Inspect Local File (Image/SVG/Video/Audio):{" "}
            <input type="file" onChange={handleFileUpload} disabled={busy} />
          </label>
        </div>

        {errorMsg ? <pre>{`Error: ${errorMsg}`}</pre> : null}
        {uploadSummary ? <pre>{uploadSummary}</pre> : null}

        {csrReport ? (
          <div className="grid">
            <div>
              <strong>CSR Image</strong>
              <p>{csrReport.imageInfo}</p>
              <img
                src={csrReport.imageUrl}
                alt="CSR WebP"
                className="preview-img"
              />
              <div className="swatches">
                {csrReport.paletteHex.map((hex) => (
                  <span key={hex} className="swatch">
                    <span className="swatch-dot" style={{ background: hex }} />
                    {hex}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <strong>CSR Video</strong>
              <p>{csrReport.videoInfo}</p>
              <img
                src={csrReport.animUrl}
                alt="CSR Anim"
                className="preview-img"
              />
            </div>
            <div>
              <strong>CSR Audio Waveform</strong>
              <p>{csrReport.audioInfo}</p>
              <canvas
                ref={canvasRef}
                width={360}
                height={76}
                className="waveform"
              />
            </div>
          </div>
        ) : null}
      </section>
    </>
  );
}
