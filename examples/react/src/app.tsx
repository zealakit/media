/* oxlint-disable next/no-img-element, react/set-state-in-effect */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  computeWaveformPeaks,
  detectSilence,
  detectSpeakerHints,
  measureLoudness,
  normalizeAudio,
  probeAudio,
  registerAudioContainerDecoder,
  splitAudioForStt,
  trimSilence,
  type AudioLoudnessMeasurement,
  type AudioProbeResult,
  type SilenceDetectResult,
  type SpeakerHint,
  type SplitForSttResult,
  type WaveformPeaksResult,
} from "@zealakit/media-audio";
import {
  AudioRoot,
  AudioTrimHandle,
  AudioWaveform,
  useAudioState,
} from "@zealakit/media-audio-react";
import {
  compositeImageGrid,
  optimizeImageForAi,
  probeImage,
  redactImageRegions,
  transformImage,
  type ImageProbeResult,
  type ImageRedactionRegion,
} from "@zealakit/media-image";
import {
  ImageCompareHandle,
  ImageCropBox,
  ImageCropHandle,
  ImageRedactionBox,
  ImageRoot,
  useImageState,
} from "@zealakit/media-image-react";
import {
  assignAudioToVideo,
  demuxAudioTrack,
  exportVideoAnimation,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  remapSubtitles,
  spliceVideo,
  trimVideo,
  type AssignAudioFit,
  type AssignAudioMode,
  type VideoProbeResult,
} from "@zealakit/media-video";
import {
  VideoRoot,
  VideoSegmentTrack,
  VideoTrimHandle,
  VideoTrimmer,
  useVideoState,
} from "@zealakit/media-video-react";
import {
  captureFramesFromVideo,
  decodeAudioContainerToWav,
  downloadBytes,
  formatBytes,
  formatMs,
  generateStudioTestCardPng,
} from "../../shared/studio-helpers.js";

type StudioTab = "image" | "video" | "audio";

const SAMPLE_VTT = `WEBVTT

00:00:00.500 --> 00:00:04.000
Opening wide shot — Zealakit Video Studio

00:00:05.000 --> 00:00:11.000
Lossless keyframe trim & multi-cut splice in Rust/Wasm

00:00:12.500 --> 00:00:22.000
Animated WebP / GIF export & demuxed AAC audio pipeline
`;

function bytesToUrl(bytes: Uint8Array, mime: string): string {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return URL.createObjectURL(new Blob([copy.buffer], { type: mime }));
}

function ImageCompareSync({
  onChange,
}: {
  readonly onChange: (
    pos: number,
    crop: { x: number; y: number; width: number; height: number },
  ) => void;
}) {
  const st = useImageState();
  useEffect(() => {
    onChange(st.comparePosition, st.crop);
  }, [st.comparePosition, st.crop, onChange]);
  return null;
}

function VideoTrimSync({
  onChange,
}: {
  readonly onChange: (startMs: number, endMs: number) => void;
}) {
  const st = useVideoState();
  useEffect(() => {
    onChange(st.trimStartMs, st.trimEndMs);
  }, [st.trimStartMs, st.trimEndMs, onChange]);
  return null;
}

function AudioTrimSync({
  onChange,
}: {
  readonly onChange: (startMs: number, endMs: number) => void;
}) {
  const st = useAudioState();
  useEffect(() => {
    onChange(st.trimStartMs, st.trimEndMs);
  }, [st.trimStartMs, st.trimEndMs, onChange]);
  return null;
}

export function App() {
  const [tab, setTab] = useState<StudioTab>("image");

  useEffect(() => {
    registerAudioContainerDecoder(decodeAudioContainerToWav);
    return () => registerAudioContainerDecoder(null);
  }, []);

  // --- IMAGE STUDIO STATE ---
  const [imgBytes, setImgBytes] = useState<Uint8Array | null>(null);
  const [imgUrl, setImgUrl] = useState<string>("");
  const [imgOutBytes, setImgOutBytes] = useState<Uint8Array | null>(null);
  const [imgOutUrl, setImgOutUrl] = useState<string>("");
  const [imgOutMime, setImgOutMime] = useState<string>("image/webp");
  const [imgProbe, setImgProbe] = useState<ImageProbeResult | null>(null);
  const [imgGridUrl, setImgGridUrl] = useState<string>("");
  const [imgStatus, setImgStatus] = useState<string>(
    "Generating studio test card…",
  );
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const [comparePos, setComparePos] = useState<number>(50);
  const [cropRect, setCropRect] = useState({
    x: 0.08,
    y: 0.08,
    width: 0.84,
    height: 0.84,
  });
  const [rotateDeg, setRotateDeg] = useState<0 | 90 | 180 | 270>(0);
  const [flipH, setFlipH] = useState(false);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [saturation, setSaturation] = useState(0);
  const [sharpen, setSharpen] = useState(0);
  const [grayscale, setGrayscale] = useState(false);
  const [imgFormat, setImgFormat] = useState<"webp" | "jpeg" | "png">("webp");
  const [imgQuality, setImgQuality] = useState(86);
  const [redactEnabled, setRedactEnabled] = useState(false);
  const [redactMode, setRedactMode] = useState<"blur" | "pixelate" | "solid">(
    "pixelate",
  );

  const redactionRegions: readonly ImageRedactionRegion[] = useMemo(
    () =>
      redactEnabled
        ? [
            {
              x: 0.05,
              y: 0.2,
              width: 0.44,
              height: 0.35,
              unit: "ratio",
              mode: redactMode,
              blockSizePx: 14,
              radiusPx: 12,
            },
          ]
        : [],
    [redactEnabled, redactMode],
  );

  const loadImageBytes = useCallback(
    async (bytes: Uint8Array, label: string) => {
      const meta = await probeImage(bytes);
      setImgBytes(bytes);
      setImgUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return bytesToUrl(bytes, meta.mimeType);
      });
      setImgOutBytes(null);
      setImgOutUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      setImgGridUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      setImgProbe(meta);
      setImgStatus(
        `Loaded ${label}: ${meta.width}x${meta.height} ${meta.format.toUpperCase()} (${formatBytes(meta.byteLength)})`,
      );
    },
    [],
  );

  useEffect(() => {
    void generateStudioTestCardPng().then((bytes) =>
      loadImageBytes(bytes, "Studio Test Card"),
    );
  }, [loadImageBytes]);

  const transformSeqRef = useRef(0);

  const runImageTransform = useCallback(async () => {
    if (!imgBytes) return;
    const seq = ++transformSeqRef.current;
    setImgStatus("Running SIMD image pipeline…");
    let working = imgBytes;
    if (redactEnabled) {
      const redacted = await redactImageRegions(working, redactionRegions, {
        format: "png",
      });
      if (seq !== transformSeqRef.current) return;
      working = redacted.data;
    }
    const res = await transformImage(working, {
      format: imgFormat,
      quality: imgQuality,
      rotate: rotateDeg,
      flipHorizontal: flipH,
      crop: {
        x: cropRect.x,
        y: cropRect.y,
        width: cropRect.width,
        height: cropRect.height,
        unit: "normalized",
      },
      adjustments: {
        brightness,
        contrast,
        saturation,
        sharpen,
        grayscale,
      },
    });
    if (seq !== transformSeqRef.current) return;
    setImgOutBytes(res.data);
    setImgOutMime(res.mimeType);
    setImgOutUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bytesToUrl(res.data, res.mimeType);
    });
    const pct = (
      ((imgBytes.byteLength - res.byteLength) / imgBytes.byteLength) *
      100
    ).toFixed(1);
    setImgStatus(
      `Rendered ${res.width}x${res.height} ${res.format.toUpperCase()} · ${formatBytes(res.byteLength)} (${pct}% delta)`,
    );
  }, [
    imgBytes,
    redactEnabled,
    redactionRegions,
    imgFormat,
    imgQuality,
    rotateDeg,
    flipH,
    cropRect,
    brightness,
    contrast,
    saturation,
    sharpen,
    grayscale,
  ]);

  const hasActiveImageEdits =
    brightness !== 0 ||
    contrast !== 0 ||
    saturation !== 0 ||
    sharpen !== 0 ||
    grayscale ||
    rotateDeg !== 0 ||
    flipH ||
    redactEnabled;

  const prevActiveEditsRef = useRef(false);

  useEffect(() => {
    if (!imgBytes) return;
    if (!hasActiveImageEdits) {
      if (prevActiveEditsRef.current) {
        prevActiveEditsRef.current = false;
        setImgOutBytes(null);
        setImgOutUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return "";
        });
      }
      return;
    }
    prevActiveEditsRef.current = true;
    const timer = setTimeout(() => {
      void runImageTransform();
    }, 150);
    return () => clearTimeout(timer);
  }, [imgBytes, hasActiveImageEdits, runImageTransform]);

  const runOptimizeForAi = useCallback(async () => {
    if (!imgBytes) return;
    const res = await optimizeImageForAi(imgBytes, {
      maxLongEdge: 768,
      preset: "vision-high",
    });
    setImgOutBytes(res.data);
    setImgOutMime(res.mimeType);
    setImgOutUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bytesToUrl(res.data, res.mimeType);
    });
    setImgStatus(
      `AI Vision Ready: ${res.width}x${res.height} (Q${res.qualityUsed}, ${formatBytes(res.byteLength)})`,
    );
  }, [imgBytes]);

  const runVisionGrid = useCallback(async () => {
    if (!imgBytes) return;
    const g = await transformImage(imgBytes, {
      format: "png",
      adjustments: { grayscale: true },
    });
    const warm = await transformImage(imgBytes, {
      format: "png",
      adjustments: { contrast: 0.35, saturation: 0.4 },
    });
    const redacted = await redactImageRegions(
      imgBytes,
      [
        {
          x: 0.05,
          y: 0.2,
          width: 0.44,
          height: 0.35,
          unit: "ratio",
          mode: "pixelate",
        },
      ],
      { format: "png" },
    );
    const grid = await compositeImageGrid(
      [imgBytes, g.data, warm.data, redacted.data],
      {
        columns: 2,
        tileWidthPx: 320,
        tileHeightPx: 200,
        gapPx: 8,
        format: "webp",
      },
    );
    setImgGridUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bytesToUrl(grid.data, grid.mimeType);
    });
    setImgStatus(
      `Built 2x2 Vision Contact Sheet: ${grid.width}x${grid.height} (${formatBytes(grid.byteLength)})`,
    );
  }, [imgBytes]);

  // --- VIDEO STUDIO STATE ---
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [vidBytes, setVidBytes] = useState<Uint8Array | null>(null);
  const [vidUrl, setVidUrl] = useState<string>("/__samples/sample-video.mp4");
  const [vidProbe, setVidProbe] = useState<VideoProbeResult | null>(null);
  const [vidTrimStart, setVidTrimStart] = useState(0);
  const [vidTrimEnd, setVidTrimEnd] = useState(12000);
  const [vidOutBytes, setVidOutBytes] = useState<Uint8Array | null>(null);
  const [vidOutUrl, setVidOutUrl] = useState<string>("");
  const [animUrl, setAnimUrl] = useState<string>("");
  const [animFormat, setAnimFormat] = useState<"webp" | "gif">("webp");
  const [vttText, setVttText] = useState<string>(SAMPLE_VTT);
  const [remappedVtt, setRemappedVtt] = useState<string>("");
  const [vidStatus, setVidStatus] = useState<string>(
    "Loading _sample/sample_video.mp4…",
  );

  const loadVideoBytes = useCallback(
    async (bytes: Uint8Array, label: string, urlOverride?: string) => {
      setVidBytes(bytes);
      setVidUrl((prev) => {
        if (prev.startsWith("blob:")) URL.revokeObjectURL(prev);
        return urlOverride ?? bytesToUrl(bytes, "video/mp4");
      });
      setVidOutBytes(null);
      setAnimUrl("");
      const meta = await probeVideo(bytes);
      setVidProbe(meta);
      setVidTrimStart(0);
      setVidTrimEnd(Math.min(meta.durationMs, 12000));
      setVidStatus(
        `Loaded ${label}: ${meta.width}x${meta.height} @ ${meta.fps.toFixed(0)}fps · ${formatMs(meta.durationMs)} · ${meta.keyframeTimestampsMs.length} keyframes`,
      );
    },
    [],
  );

  const loadSampleVideo = useCallback(async () => {
    const resp = await fetch("/__samples/sample-video.mp4");
    const bytes = new Uint8Array(await resp.arrayBuffer());
    await loadVideoBytes(
      bytes,
      "sample_video.mp4",
      "/__samples/sample-video.mp4",
    );
  }, [loadVideoBytes]);

  useEffect(() => {
    void loadSampleVideo().catch((e: unknown) => {
      setVidStatus(`Failed to load sample_video.mp4: ${String(e)}`);
    });
  }, [loadSampleVideo]);

  const runTrimVideo = useCallback(async () => {
    if (!vidBytes) return;
    setVidStatus("Running lossless keyframe trim…");
    const res = await trimVideo(vidBytes, {
      startMs: vidTrimStart,
      endMs: vidTrimEnd,
    });
    setVidOutBytes(res.data);
    setVidOutUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bytesToUrl(res.data, "video/mp4");
    });
    setVidStatus(
      `Trimmed MP4: ${formatMs(res.durationMs)} · ${formatBytes(res.byteLength)}`,
    );
  }, [vidBytes, vidTrimStart, vidTrimEnd]);

  const runSpliceVideo = useCallback(async () => {
    if (!vidBytes || !vidProbe) return;
    setVidStatus("Splicing multi-cut keepSegments…");
    const mid = Math.round(vidProbe.durationMs * 0.5);
    const keepSegments = [
      { startMs: 0, endMs: Math.min(5000, mid) },
      {
        startMs: Math.max(mid, 12000),
        endMs: Math.min(vidProbe.durationMs, Math.max(mid, 12000) + 6000),
      },
    ];
    const res = await spliceVideo(vidBytes, { keepSegments });
    setVidOutBytes(res.data);
    setVidOutUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bytesToUrl(res.data, "video/mp4");
    });
    const cues = await parseSubtitles(vttText);
    const remapped = await remapSubtitles(cues, keepSegments);
    setRemappedVtt(await formatSubtitles(remapped, "vtt"));
    setVidStatus(
      `Spliced ${res.keptSegments.length} segments -> ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`,
    );
  }, [vidBytes, vidProbe, vttText]);

  const runExportAnimation = useCallback(async () => {
    const el = videoRef.current;
    if (!el) return;
    setVidStatus(`Capturing frames for Animated ${animFormat.toUpperCase()}…`);
    const frames = await captureFramesFromVideo(
      el,
      vidTrimStart,
      Math.min(vidTrimEnd, vidTrimStart + 3000),
      6,
      320,
      180,
    );
    const res = await exportVideoAnimation(frames, {
      fps: 4,
      format: animFormat,
    });
    setAnimUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bytesToUrl(res.data, res.mimeType);
    });
    setVidStatus(
      `Exported ${res.frameCount}-frame ${res.format.toUpperCase()} (${formatBytes(res.byteLength)})`,
    );
  }, [animFormat, vidTrimStart, vidTrimEnd]);

  const [assignMode, setAssignMode] = useState<AssignAudioMode>("replace");
  const [assignFit, setAssignFit] = useState<AssignAudioFit>("trim-audio");
  const [assignAudBytes, setAssignAudBytes] = useState<Uint8Array | null>(null);

  // --- AUDIO STUDIO STATE ---
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [audBytes, setAudBytes] = useState<Uint8Array | null>(null);

  const runAssignAudio = useCallback(async () => {
    const audioSrc = assignAudBytes ?? audBytes;
    if (!vidBytes || !audioSrc) return;
    setVidStatus("Assigning audio to video…");
    try {
      const res = await assignAudioToVideo(vidBytes, audioSrc, {
        mode: assignMode,
        fit: assignFit,
      });
      setVidOutBytes(res.data);
      setVidOutUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return bytesToUrl(res.data, "video/mp4");
      });
      setVidStatus(
        `Assigned audio (${assignMode}, ${assignFit}): ${res.audioTrackCount} track(s) · ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`,
      );
    } catch (e) {
      setVidStatus(`Assign audio failed: ${String(e)}`);
    }
  }, [vidBytes, assignAudBytes, audBytes, assignMode, assignFit]);
  const [audUrl, setAudUrl] = useState<string>("/__samples/sample-audio.mp4");
  const [audProbe, setAudProbe] = useState<AudioProbeResult | null>(null);
  const [audPeaks, setAudPeaks] = useState<WaveformPeaksResult | null>(null);
  const [audLoudness, setAudLoudness] =
    useState<AudioLoudnessMeasurement | null>(null);
  const [audSilence, setAudSilence] = useState<SilenceDetectResult | null>(
    null,
  );
  const [audSpeakers, setAudSpeakers] = useState<readonly SpeakerHint[]>([]);
  const [audTrimStart, setAudTrimStart] = useState(0);
  const [audTrimEnd, setAudTrimEnd] = useState(15000);
  const [targetLufs, setTargetLufs] = useState(-16);
  const [highPassHz, setHighPassHz] = useState(80);
  const [audOutBytes, setAudOutBytes] = useState<Uint8Array | null>(null);
  const [audOutUrl, setAudOutUrl] = useState<string>("");
  const [sttResult, setSttResult] = useState<SplitForSttResult | null>(null);
  const [audStatus, setAudStatus] = useState<string>(
    "Loading _sample/sample_audio.mp4…",
  );

  const loadAudioBytes = useCallback(
    async (bytes: Uint8Array, label: string, urlOverride?: string) => {
      setAudBytes(bytes);
      setAudUrl((prev) => {
        if (prev.startsWith("blob:")) URL.revokeObjectURL(prev);
        return urlOverride ?? bytesToUrl(bytes, "audio/mp4");
      });
      setAudOutBytes(null);
      setSttResult(null);
      const meta = await probeAudio(bytes);
      setAudProbe(meta);
      setAudTrimStart(0);
      setAudTrimEnd(Math.min(meta.durationMs, 15000));
      setAudStatus(
        `Probed ${label}: ${meta.format.toUpperCase()}/${meta.codec.toUpperCase()} · ${meta.sampleRate} Hz · ${meta.channels}ch · ${formatMs(meta.durationMs)}`,
      );

      const [peaks, loud, sil, speakers] = await Promise.all([
        computeWaveformPeaks(bytes, { buckets: 180 }),
        measureLoudness(bytes),
        detectSilence(bytes, { thresholdDb: -38, minSilenceDurationMs: 400 }),
        detectSpeakerHints(bytes, { minTurnMs: 1200 }),
      ]);
      setAudPeaks(peaks);
      setAudLoudness(loud);
      setAudSilence(sil);
      setAudSpeakers(speakers);
    },
    [],
  );

  const loadSampleAudio = useCallback(async () => {
    const resp = await fetch("/__samples/sample-audio.mp4");
    const bytes = new Uint8Array(await resp.arrayBuffer());
    await loadAudioBytes(
      bytes,
      "sample_audio.mp4",
      "/__samples/sample-audio.mp4",
    );
  }, [loadAudioBytes]);

  useEffect(() => {
    void loadSampleAudio().catch((e: unknown) => {
      setAudStatus(`Failed to load sample_audio.mp4: ${String(e)}`);
    });
  }, [loadSampleAudio]);

  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    if (!canvas || !audPeaks) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#0a0f17";
    ctx.fillRect(0, 0, w, h);
    const mid = h / 2;
    const barW = w / Math.max(1, audPeaks.buckets);
    for (let i = 0; i < audPeaks.buckets; i += 1) {
      const peak = Math.max(
        Math.abs(audPeaks.mins[i] ?? 0),
        Math.abs(audPeaks.maxs[i] ?? 0),
      );
      const barH = Math.max(2, peak * (h * 0.85));
      ctx.fillStyle = "#7aa2ff";
      ctx.fillRect(i * barW, mid - barH / 2, Math.max(1.5, barW - 1), barH);
    }
  }, [audPeaks]);

  const runNormalizeAudio = useCallback(async () => {
    if (!audBytes) return;
    setAudStatus(`Normalizing to ${targetLufs} LUFS + ${highPassHz} Hz HPF…`);
    const res = await normalizeAudio(audBytes, {
      targetLufs,
      highPassHz,
      format: "wav",
    });
    setAudOutBytes(res.data);
    setAudOutUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bytesToUrl(res.data, "audio/wav");
    });
    setAudStatus(
      `Normalized WAV: ${res.measurement.integratedLufs.toFixed(1)} LUFS · Peak ${res.measurement.truePeakDbtp.toFixed(1)} dBTP · ${formatBytes(res.byteLength)}`,
    );
  }, [audBytes, targetLufs, highPassHz]);

  const runTrimSilence = useCallback(async () => {
    if (!audBytes) return;
    const res = await trimSilence(audBytes, {
      mode: "all",
      thresholdDb: -38,
      format: "wav",
    });
    setAudOutBytes(res.data);
    setAudOutUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return bytesToUrl(res.data, "audio/wav");
    });
    setAudStatus(
      `Silence Trimmed WAV: ${formatMs(res.durationMs)} · ${formatBytes(res.byteLength)}`,
    );
  }, [audBytes]);

  const runSplitStt = useCallback(async () => {
    if (!audBytes) return;
    const res = await splitAudioForStt(audBytes, {
      maxChunkDurationMs: 10000,
      format: "wav",
    });
    setSttResult(res);
    setAudStatus(
      `Split into ${res.chunks.length} STT-ready WAV chunks (${res.sampleRate} Hz)`,
    );
  }, [audBytes]);

  const sendDemuxedAudio = useCallback(async () => {
    if (!vidBytes) return;
    const res = await demuxAudioTrack(vidBytes, { trackIndex: 0 });
    await loadAudioBytes(res.data, "demuxed-from-video.m4a");
    setTab("audio");
  }, [vidBytes, loadAudioBytes]);

  const sendVideoFrameToImage = useCallback(async () => {
    const el = videoRef.current;
    if (!el) return;
    const canvas = document.createElement("canvas");
    canvas.width = el.videoWidth || 1280;
    canvas.height = el.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, "image/png"),
    );
    if (!blob) return;
    await loadImageBytes(
      new Uint8Array(await blob.arrayBuffer()),
      "Video Frame",
    );
    setTab("image");
  }, [loadImageBytes]);

  return (
    <main className="studio-shell">
      <header className="masthead">
        <div>
          <p className="eyebrow">@zealakit/media · Rust/Wasm + UI-Engine</p>
          <h1>Media Studio Showcase</h1>
          <p className="lede">
            Local client-side image, video, and audio processing preloaded with{" "}
            <code>_sample/sample_video.mp4</code> and{" "}
            <code>_sample/sample_audio.mp4</code>.
          </p>
        </div>
        <div className="tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            data-active={tab === "image"}
            onClick={() => setTab("image")}
          >
            Image Studio
          </button>
          <button
            type="button"
            role="tab"
            data-active={tab === "video"}
            onClick={() => setTab("video")}
          >
            Video Studio
          </button>
          <button
            type="button"
            role="tab"
            data-active={tab === "audio"}
            onClick={() => setTab("audio")}
          >
            Audio Studio
          </button>
        </div>
      </header>

      {tab === "image" && (
        <section className="studio-grid">
          <div className="panel">
            <div className="panel-head">
              <h2>Interactive Crop, Compare & PII Redaction</h2>
              <div className="toolbar-row">
                <label className="file-btn">
                  Upload Image
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        await loadImageBytes(
                          new Uint8Array(await f.arrayBuffer()),
                          f.name,
                        );
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    void generateStudioTestCardPng().then((b) =>
                      loadImageBytes(b, "Studio Test Card"),
                    )
                  }
                >
                  Reset Card
                </button>
              </div>
            </div>

            <ImageRoot className="image-stage" aspectRatio={aspectRatio}>
              <ImageCompareSync
                onChange={(pos, crop) => {
                  setComparePos(pos);
                  setCropRect(crop);
                }}
              />
              {imgUrl && <img src={imgUrl} alt="Original input" />}
              {imgOutUrl && (
                <>
                  <img
                    src={imgOutUrl}
                    alt="Transformed output"
                    style={{
                      clipPath: `inset(0 0 0 ${Math.round(comparePos)}%)`,
                    }}
                  />
                  <span className="compare-badge compare-badge-left">
                    Original
                  </span>
                  <span className="compare-badge compare-badge-right">
                    Adjusted
                  </span>
                </>
              )}
              <ImageCropBox>
                <ImageCropHandle handle="nw" />
                <ImageCropHandle handle="ne" />
                <ImageCropHandle handle="se" />
                <ImageCropHandle handle="sw" />
              </ImageCropBox>
              <ImageCompareHandle style={{ left: `${comparePos}%` }} />
              <ImageRedactionBox regions={redactionRegions} />
            </ImageRoot>

            <div className="pill-row">
              {imgProbe && (
                <span className="pill">
                  Input: {imgProbe.width}x{imgProbe.height}{" "}
                  {imgProbe.format.toUpperCase()} (
                  {formatBytes(imgProbe.byteLength)})
                </span>
              )}
              <span className="pill">
                Crop: {Math.round(cropRect.width * 100)}% x{" "}
                {Math.round(cropRect.height * 100)}%
              </span>
            </div>
            <div className="status-banner">{imgStatus}</div>

            {imgGridUrl && (
              <div style={{ marginTop: 14 }}>
                <h3>Vision-AI 2x2 Contact Sheet</h3>
                <img
                  src={imgGridUrl}
                  alt="2x2 AI grid"
                  className="media-player"
                />
              </div>
            )}
          </div>

          <aside className="panel">
            <div className="control-group">
              <h3>Geometry & Aspect</h3>
              <div className="toolbar-row">
                <button
                  type="button"
                  data-active={aspectRatio === null}
                  onClick={() => setAspectRatio(null)}
                >
                  Free
                </button>
                <button
                  type="button"
                  data-active={aspectRatio === 1}
                  onClick={() => setAspectRatio(1)}
                >
                  1:1
                </button>
                <button
                  type="button"
                  data-active={aspectRatio === 16 / 9}
                  onClick={() => setAspectRatio(16 / 9)}
                >
                  16:9
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRotateDeg((d) => ((d + 90) % 360) as 0 | 90 | 180 | 270)
                  }
                >
                  Rotate {rotateDeg}°
                </button>
                <button
                  type="button"
                  data-active={flipH}
                  onClick={() => setFlipH((v) => !v)}
                >
                  Flip H
                </button>
              </div>
            </div>

            <div className="control-group">
              <h3>SIMD Adjustments</h3>
              <label className="slider-row">
                <span>Brightness</span>
                <input
                  type="range"
                  min={-0.6}
                  max={0.6}
                  step={0.05}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                />
                <span>{brightness.toFixed(2)}</span>
              </label>
              <label className="slider-row">
                <span>Contrast</span>
                <input
                  type="range"
                  min={-0.6}
                  max={0.6}
                  step={0.05}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                />
                <span>{contrast.toFixed(2)}</span>
              </label>
              <label className="slider-row">
                <span>Saturation</span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={saturation}
                  onChange={(e) => setSaturation(Number(e.target.value))}
                />
                <span>{saturation.toFixed(2)}</span>
              </label>
              <label className="slider-row">
                <span>Sharpen</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={sharpen}
                  onChange={(e) => setSharpen(Number(e.target.value))}
                />
                <span>{sharpen.toFixed(1)}</span>
              </label>
              <div className="toolbar-row">
                <button
                  type="button"
                  data-active={grayscale}
                  onClick={() => setGrayscale((v) => !v)}
                >
                  Grayscale
                </button>
                <button
                  type="button"
                  data-active={redactEnabled}
                  onClick={() => setRedactEnabled((v) => !v)}
                >
                  PII Redact ({redactMode})
                </button>
                <select
                  value={redactMode}
                  onChange={(e) =>
                    setRedactMode(
                      e.target.value as "blur" | "pixelate" | "solid",
                    )
                  }
                >
                  <option value="pixelate">Pixelate</option>
                  <option value="blur">Blur</option>
                  <option value="solid">Solid</option>
                </select>
              </div>
            </div>

            <div className="control-group">
              <h3>Export & Vision AI</h3>
              <div className="toolbar-row" style={{ marginBottom: 10 }}>
                <select
                  value={imgFormat}
                  onChange={(e) =>
                    setImgFormat(e.target.value as "webp" | "jpeg" | "png")
                  }
                >
                  <option value="webp">WebP</option>
                  <option value="jpeg">JPEG</option>
                  <option value="png">PNG</option>
                </select>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>
                  Q: {imgQuality}
                  <input
                    type="range"
                    min={30}
                    max={100}
                    value={imgQuality}
                    onChange={(e) => setImgQuality(Number(e.target.value))}
                    style={{ width: 90, marginLeft: 6 }}
                  />
                </label>
              </div>
              <div className="toolbar-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void runImageTransform()}
                >
                  Apply Wasm Transform
                </button>
                <button type="button" onClick={() => void runOptimizeForAi()}>
                  Optimize for AI
                </button>
                <button type="button" onClick={() => void runVisionGrid()}>
                  2x2 Grid
                </button>
                {imgOutBytes && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadBytes(
                        imgOutBytes,
                        `output.${imgFormat}`,
                        imgOutMime,
                      )
                    }
                  >
                    Download
                  </button>
                )}
              </div>
            </div>
          </aside>
        </section>
      )}

      {tab === "video" && (
        <section className="studio-grid">
          <div className="panel">
            <div className="panel-head">
              <h2>Video Trimmer, Splice & Animation</h2>
              <div className="toolbar-row">
                <label className="file-btn">
                  Upload MP4
                  <input
                    type="file"
                    accept="video/mp4"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        await loadVideoBytes(
                          new Uint8Array(await f.arrayBuffer()),
                          f.name,
                        );
                    }}
                  />
                </label>
                <button type="button" onClick={() => void loadSampleVideo()}>
                  Reset sample_video.mp4
                </button>
              </div>
            </div>

            <video
              ref={videoRef}
              className="media-player"
              src={vidUrl}
              controls
              playsInline
            >
              <track kind="captions" />
            </video>

            <VideoRoot
              durationMs={vidProbe?.durationMs ?? 30024}
              trimStartMs={vidTrimStart}
              trimEndMs={vidTrimEnd}
            >
              <VideoTrimSync
                onChange={(s, e) => {
                  setVidTrimStart(s);
                  setVidTrimEnd(e);
                }}
              />
              <VideoTrimmer className="timeline-track">
                <div
                  className="timeline-selection"
                  style={{
                    left: `${(vidTrimStart / Math.max(1, vidProbe?.durationMs ?? 30024)) * 100}%`,
                    width: `${Math.max(1, ((vidTrimEnd - vidTrimStart) / Math.max(1, vidProbe?.durationMs ?? 30024)) * 100)}%`,
                  }}
                />
                <VideoTrimHandle
                  side="start"
                  style={{
                    left: `${(vidTrimStart / Math.max(1, vidProbe?.durationMs ?? 30024)) * 100}%`,
                  }}
                />
                <VideoTrimHandle
                  side="end"
                  style={{
                    left: `${(vidTrimEnd / Math.max(1, vidProbe?.durationMs ?? 30024)) * 100}%`,
                  }}
                />
              </VideoTrimmer>
              <VideoSegmentTrack
                durationMs={vidProbe?.durationMs ?? 30024}
                segments={[
                  { startMs: vidTrimStart, endMs: vidTrimEnd, kept: true },
                ]}
              />
            </VideoRoot>

            <div className="pill-row">
              <span className="pill">
                Trim: {formatMs(vidTrimStart)} → {formatMs(vidTrimEnd)}
              </span>
              {vidProbe && (
                <span className="pill">
                  {(vidProbe.videoTracks[0]?.codec ?? "h264").toUpperCase()} +{" "}
                  {(vidProbe.audioTracks[0]?.codec ?? "none").toUpperCase()} ·{" "}
                  {vidProbe.width}x{vidProbe.height}
                </span>
              )}
            </div>
            <div className="status-banner">{vidStatus}</div>

            {vidOutUrl && (
              <div style={{ marginTop: 14 }}>
                <h3>Trimmed / Spliced Output Preview</h3>
                <video
                  className="media-player"
                  src={vidOutUrl}
                  controls
                  playsInline
                >
                  <track kind="captions" />
                </video>
              </div>
            )}
            {animUrl && (
              <div style={{ marginTop: 14 }}>
                <h3>Animated {animFormat.toUpperCase()} Preview</h3>
                <img
                  src={animUrl}
                  alt="Animated preview"
                  className="media-player"
                  style={{ maxWidth: 360 }}
                />
              </div>
            )}
          </div>

          <aside className="panel">
            <div className="control-group">
              <h3>Lossless MP4 Operations</h3>
              <div className="toolbar-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void runTrimVideo()}
                >
                  Trim MP4
                </button>
                <button type="button" onClick={() => void runSpliceVideo()}>
                  Multi-Cut Splice
                </button>
                <button type="button" onClick={() => void sendDemuxedAudio()}>
                  Demux → Audio Studio
                </button>
                <button
                  type="button"
                  onClick={() => void sendVideoFrameToImage()}
                >
                  Frame → Image Studio
                </button>
                {vidOutBytes && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadBytes(
                        vidOutBytes,
                        "edited-video.mp4",
                        "video/mp4",
                      )
                    }
                  >
                    Download MP4
                  </button>
                )}
              </div>
            </div>

            <div className="control-group">
              <h3>Animated Clip Export</h3>
              <div className="toolbar-row">
                <select
                  value={animFormat}
                  onChange={(e) =>
                    setAnimFormat(e.target.value as "webp" | "gif")
                  }
                >
                  <option value="webp">Animated WebP</option>
                  <option value="gif">GIF89a</option>
                </select>
                <button type="button" onClick={() => void runExportAnimation()}>
                  Export 6-Frame {animFormat.toUpperCase()}
                </button>
              </div>
            </div>

            <div className="control-group">
              <h3>Assign / Replace Audio</h3>
              <div className="toolbar-row">
                <select
                  value={assignMode}
                  onChange={(e) =>
                    setAssignMode(e.target.value as AssignAudioMode)
                  }
                >
                  <option value="replace">Replace Audio</option>
                  <option value="add">Add Audio Track</option>
                </select>
                <select
                  value={assignFit}
                  onChange={(e) =>
                    setAssignFit(e.target.value as AssignAudioFit)
                  }
                >
                  <option value="trim-audio">Trim Audio</option>
                  <option value="loop-audio">Loop Audio</option>
                  <option value="shortest">Shortest</option>
                  <option value="keep-all">Keep All</option>
                </select>
              </div>
              <div className="toolbar-row">
                <label className="file-btn">
                  Audio File (or sample_audio.mp4)
                  <input
                    type="file"
                    accept="audio/*,video/mp4"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setAssignAudBytes(
                          new Uint8Array(await f.arrayBuffer()),
                        );
                        setVidStatus(`Loaded audio source: ${f.name}`);
                      }
                    }}
                  />
                </label>
                <button type="button" onClick={() => void runAssignAudio()}>
                  Assign Audio to Video
                </button>
              </div>
            </div>

            {vidProbe && vidProbe.keyframeTimestampsMs.length > 0 && (
              <div className="control-group">
                <h3>Keyframes ({vidProbe.keyframeTimestampsMs.length})</h3>
                <div className="toolbar-row">
                  {vidProbe.keyframeTimestampsMs.map((tsMs) => (
                    <button
                      key={tsMs}
                      type="button"
                      onClick={() => {
                        if (videoRef.current)
                          videoRef.current.currentTime = tsMs / 1000;
                      }}
                    >
                      {formatMs(tsMs)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="control-group">
              <h3>WebVTT Subtitles</h3>
              <textarea
                rows={5}
                value={vttText}
                onChange={(e) => setVttText(e.target.value)}
                style={{ width: "100%" }}
              />
              {remappedVtt && (
                <pre
                  className="status-banner"
                  style={{ whiteSpace: "pre-wrap" }}
                >
                  {remappedVtt}
                </pre>
              )}
            </div>
          </aside>
        </section>
      )}

      {tab === "audio" && (
        <section className="studio-grid">
          <div className="panel">
            <div className="panel-head">
              <h2>Waveform, Loudness & STT Studio</h2>
              <div className="toolbar-row">
                <label className="file-btn">
                  Upload Audio
                  <input
                    type="file"
                    accept="audio/*,video/mp4"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        await loadAudioBytes(
                          new Uint8Array(await f.arrayBuffer()),
                          f.name,
                        );
                    }}
                  />
                </label>
                <button type="button" onClick={() => void loadSampleAudio()}>
                  Reset sample_audio.mp4
                </button>
              </div>
            </div>

            <audio
              className="media-player"
              src={audUrl}
              controls
              style={{ marginBottom: 12 }}
            >
              <track kind="captions" />
            </audio>

            <AudioRoot
              durationMs={audProbe?.durationMs ?? 30022}
              trimStartMs={audTrimStart}
              trimEndMs={audTrimEnd}
            >
              <AudioTrimSync
                onChange={(s, e) => {
                  setAudTrimStart(s);
                  setAudTrimEnd(e);
                }}
              />
              <AudioWaveform
                speakerHints={audSpeakers}
                durationMs={audProbe?.durationMs ?? 30022}
                className="timeline-track"
                style={{ height: 112 }}
              >
                <canvas
                  ref={waveformCanvasRef}
                  width={720}
                  height={112}
                  className="waveform-canvas"
                />
                <AudioTrimHandle
                  side="start"
                  style={{
                    left: `${(audTrimStart / Math.max(1, audProbe?.durationMs ?? 30022)) * 100}%`,
                  }}
                />
                <AudioTrimHandle
                  side="end"
                  style={{
                    left: `${(audTrimEnd / Math.max(1, audProbe?.durationMs ?? 30022)) * 100}%`,
                  }}
                />
              </AudioWaveform>
            </AudioRoot>

            <div className="pill-row">
              {audProbe && (
                <span className="pill">
                  {audProbe.format.toUpperCase()}/{audProbe.codec.toUpperCase()}{" "}
                  · {audProbe.sampleRate} Hz · {audProbe.channels}ch
                </span>
              )}
              <span className="pill">Speaker turns: {audSpeakers.length}</span>
              {audSilence && (
                <span className="pill">
                  Silence segments: {audSilence.silenceSegments.length}
                </span>
              )}
            </div>
            <div className="status-banner">{audStatus}</div>

            {audOutUrl && (
              <div style={{ marginTop: 14 }}>
                <h3>Processed WAV Output</h3>
                <audio className="media-player" src={audOutUrl} controls>
                  <track kind="captions" />
                </audio>
              </div>
            )}
          </div>

          <aside className="panel">
            {audLoudness && (
              <div className="control-group">
                <h3>EBU R128 Loudness</h3>
                <div className="metric-grid">
                  <div className="metric-card">
                    <div className="metric-label">Integrated</div>
                    <div className="metric-value">
                      {audLoudness.integratedLufs.toFixed(1)} LUFS
                    </div>
                  </div>
                  <div className="metric-card">
                    <div className="metric-label">True Peak</div>
                    <div className="metric-value">
                      {audLoudness.truePeakDbtp.toFixed(1)} dBTP
                    </div>
                  </div>
                  <div className="metric-card">
                    <div className="metric-label">Range (LRA)</div>
                    <div className="metric-value">
                      {audLoudness.loudnessRangeLu.toFixed(1)} LU
                    </div>
                  </div>
                  <div className="metric-card">
                    <div className="metric-label">Duration</div>
                    <div className="metric-value">
                      {formatMs(audLoudness.durationMs)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="control-group">
              <h3>DSP Normalize & Cleanup</h3>
              <label className="slider-row">
                <span>Target LUFS</span>
                <input
                  type="range"
                  min={-24}
                  max={-9}
                  step={1}
                  value={targetLufs}
                  onChange={(e) => setTargetLufs(Number(e.target.value))}
                />
                <span>{targetLufs}</span>
              </label>
              <label className="slider-row">
                <span>High-Pass Hz</span>
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={10}
                  value={highPassHz}
                  onChange={(e) => setHighPassHz(Number(e.target.value))}
                />
                <span>{highPassHz}</span>
              </label>
              <div className="toolbar-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void runNormalizeAudio()}
                >
                  Normalize WAV
                </button>
                <button type="button" onClick={() => void runTrimSilence()}>
                  Trim Silence
                </button>
                <button type="button" onClick={() => void runSplitStt()}>
                  Split for STT
                </button>
                {audOutBytes && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadBytes(audOutBytes, "normalized.wav", "audio/wav")
                    }
                  >
                    Download WAV
                  </button>
                )}
              </div>
            </div>

            {sttResult && (
              <div className="control-group">
                <h3>STT Chunks ({sttResult.chunks.length})</h3>
                <div className="chunk-list">
                  {sttResult.chunks.map((c) => (
                    <div key={c.index} className="chunk-item">
                      <span>
                        #{c.index + 1} · {formatMs(c.startMs)}–
                        {formatMs(c.endMs)} ({formatBytes(c.byteLength)})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadBytes(
                            c.data,
                            `stt-chunk-${c.index + 1}.wav`,
                            "audio/wav",
                          )
                        }
                      >
                        WAV
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </section>
      )}
    </main>
  );
}
