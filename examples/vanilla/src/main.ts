import "./styles.css";
import {
  computeWaveformPeaks,
  measureLoudness,
  normalizeAudio,
  probeAudio,
  registerAudioContainerDecoder,
  splitAudioForStt,
} from "@zealakit/media-audio";
import { createAudioTrimmer } from "@zealakit/media-audio-vanilla";
import {
  optimizeImageForAi,
  probeImage,
  redactImageRegions,
  transformImage,
} from "@zealakit/media-image";
import { createImageStudio } from "@zealakit/media-image-vanilla";
import { demuxAudioTrack, probeVideo, trimVideo } from "@zealakit/media-video";
import { createVideoTrimmer } from "@zealakit/media-video-vanilla";
import {
  decodeAudioContainerToWav,
  downloadBytes,
  formatBytes,
  formatMs,
  generateStudioTestCardPng,
} from "../../shared/studio-helpers.js";

registerAudioContainerDecoder(decodeAudioContainerToWav);

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  for (const child of children) {
    node.append(
      typeof child === "string" ? document.createTextNode(child) : child,
    );
  }
  return node;
}

const app = document.getElementById("app");
if (!app) throw new Error("#app missing");

const shell = el("main", { class: "studio-shell" });
const header = el("header", { class: "masthead" }, [
  el("div", {}, [
    el("p", { class: "eyebrow" }, [
      "@zealakit/media · Vanilla TS + Controllers",
    ]),
    el("h1", {}, ["Media Studio Showcase"]),
    el("p", { class: "lede" }, [
      "Zero-framework headless controllers driving local Rust/Wasm image, video, and audio pipelines with _sample assets.",
    ]),
  ]),
]);

const tabBar = el("div", { class: "tab-bar" });
const btnTabImg = el("button", { type: "button", "data-active": "true" }, [
  "Image Studio",
]);
const btnTabVid = el("button", { type: "button", "data-active": "false" }, [
  "Video Studio",
]);
const btnTabAud = el("button", { type: "button", "data-active": "false" }, [
  "Audio Studio",
]);
tabBar.append(btnTabImg, btnTabVid, btnTabAud);
header.append(tabBar);
shell.append(header);

// --- IMAGE PANEL ---
const imgSection = el("section", { class: "studio-grid" });
const imgStagePanel = el("div", { class: "panel" });
const imgStage = el("div", { class: "image-stage" });
const imgOrig = el("img", { alt: "Original" });
const imgOut = el("img", { alt: "Processed" });
imgOut.style.display = "none";
const cropBox = el("div", { "data-slot": "image-crop-box" });
const hNw = el("button", {
  type: "button",
  "data-slot": "image-crop-handle",
  "data-handle": "nw",
  "aria-label": "NW",
});
const hSe = el("button", {
  type: "button",
  "data-slot": "image-crop-handle",
  "data-handle": "se",
  "aria-label": "SE",
});
cropBox.append(hNw, hSe);
const cmpHandle = el("div", {
  "data-slot": "image-compare-handle",
  tabindex: "0",
  role: "separator",
});
imgStage.append(imgOrig, imgOut, cropBox, cmpHandle);

const imgStatus = el("div", { class: "status-banner" }, [
  "Loading studio test card…",
]);
const imgControls = el("aside", { class: "panel" });
const btnApplyImg = el("button", { type: "button", class: "btn-primary" }, [
  "Apply WebP + Contrast",
]);
const btnRedactImg = el("button", { type: "button" }, ["Redact PII"]);
const btnAiImg = el("button", { type: "button" }, ["Optimize for AI"]);
const btnDlImg = el("button", { type: "button" }, ["Download"]);
btnDlImg.disabled = true;

const imgStudio = createImageStudio(imgStage);
const imgCtrl = imgStudio.controller;
imgCtrl.bindCropHandle(hNw, "nw", () => imgStage.getBoundingClientRect());
imgCtrl.bindCropHandle(hSe, "se", () => imgStage.getBoundingClientRect());
imgCtrl.bindCompareHandle(cmpHandle, () => imgStage.getBoundingClientRect());
imgCtrl.store.subscribe(() => {
  const st = imgCtrl.store.getSnapshot();
  cropBox.style.left = `${st.crop.x * 100}%`;
  cropBox.style.top = `${st.crop.y * 100}%`;
  cropBox.style.width = `${st.crop.width * 100}%`;
  cropBox.style.height = `${st.crop.height * 100}%`;
  cmpHandle.style.left = `${st.comparePosition * 100}%`;
  imgOut.style.clipPath = `inset(0 0 0 ${Math.round(st.comparePosition * 100)}%)`;
});

let currentImgBytes: Uint8Array = new Uint8Array(0);
let currentImgOut: Uint8Array | null = null;

async function setImageBytes(bytes: Uint8Array, label: string) {
  currentImgBytes = bytes;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  imgOrig.src = URL.createObjectURL(
    new Blob([copy.buffer], { type: "image/png" }),
  );
  const meta = await probeImage(bytes);
  imgStatus.textContent = `${label}: ${meta.width}x${meta.height} ${meta.format.toUpperCase()} (${formatBytes(meta.byteLength)})`;
}

btnApplyImg.addEventListener("click", async () => {
  const crop = imgCtrl.store.getSnapshot().crop;
  const res = await transformImage(currentImgBytes, {
    format: "webp",
    quality: 85,
    adjustments: { contrast: 0.25, sharpen: 0.3 },
    crop: { ...crop, unit: "normalized" },
  });
  currentImgOut = res.data;
  const copy = new Uint8Array(res.data.byteLength);
  copy.set(res.data);
  imgOut.src = URL.createObjectURL(
    new Blob([copy.buffer], { type: res.mimeType }),
  );
  imgOut.style.display = "block";
  btnDlImg.disabled = false;
  imgStatus.textContent = `Transformed: ${res.width}x${res.height} WEBP (${formatBytes(res.byteLength)})`;
});

btnRedactImg.addEventListener("click", async () => {
  const res = await redactImageRegions(
    currentImgBytes,
    [
      {
        x: 0.05,
        y: 0.2,
        width: 0.44,
        height: 0.35,
        unit: "ratio",
        mode: "pixelate",
        blockSizePx: 14,
      },
    ],
    { format: "webp" },
  );
  currentImgOut = res.data;
  const copy = new Uint8Array(res.data.byteLength);
  copy.set(res.data);
  imgOut.src = URL.createObjectURL(
    new Blob([copy.buffer], { type: res.mimeType }),
  );
  imgOut.style.display = "block";
  btnDlImg.disabled = false;
  imgStatus.textContent = `Redacted ${res.redactedCount} PII region(s) (${formatBytes(res.byteLength)})`;
});

btnAiImg.addEventListener("click", async () => {
  const res = await optimizeImageForAi(currentImgBytes, {
    maxLongEdge: 768,
    preset: "vision-high",
  });
  currentImgOut = res.data;
  const copy = new Uint8Array(res.data.byteLength);
  copy.set(res.data);
  imgOut.src = URL.createObjectURL(
    new Blob([copy.buffer], { type: res.mimeType }),
  );
  imgOut.style.display = "block";
  btnDlImg.disabled = false;
  imgStatus.textContent = `AI Vision Ready: ${res.width}x${res.height} (Q${res.qualityUsed}, ${formatBytes(res.byteLength)})`;
});

btnDlImg.addEventListener("click", () => {
  if (currentImgOut)
    downloadBytes(currentImgOut, "vanilla-output.webp", "image/webp");
});

const imgFileInput = el("input", { type: "file", accept: "image/*" });
imgFileInput.addEventListener("change", async () => {
  const f = imgFileInput.files?.[0];
  if (f) await setImageBytes(new Uint8Array(await f.arrayBuffer()), f.name);
});

imgStagePanel.append(
  el("div", { class: "panel-head" }, [
    el("h2", {}, ["Interactive Crop & Compare"]),
    el("label", { class: "file-btn" }, ["Upload Image", imgFileInput]),
  ]),
  imgStage,
  imgStatus,
);
imgControls.append(
  el("h3", {}, ["Actions"]),
  el("div", { class: "toolbar-row" }, [
    btnApplyImg,
    btnRedactImg,
    btnAiImg,
    btnDlImg,
  ]),
);
imgSection.append(imgStagePanel, imgControls);

// --- VIDEO PANEL ---
const vidSection = el("section", { class: "studio-grid" });
vidSection.style.display = "none";
const vidStagePanel = el("div", { class: "panel" });
const vidPlayer = el("video", {
  class: "media-player",
  src: "/__samples/sample-video.mp4",
  controls: "true",
  playsinline: "true",
});
const vidTrimmer = el("div", {
  class: "timeline-track",
  "data-slot": "video-trimmer",
});
const vidSel = el("div", { class: "timeline-selection" });
const vidHStart = el("button", {
  type: "button",
  "data-slot": "video-trim-handle",
  "data-side": "start",
  "aria-label": "Trim start",
});
const vidHEnd = el("button", {
  type: "button",
  "data-slot": "video-trim-handle",
  "data-side": "end",
  "aria-label": "Trim end",
});
vidTrimmer.append(vidSel, vidHStart, vidHEnd);
const vidStatus = el("div", { class: "status-banner" }, [
  "Loading _sample/sample_video.mp4…",
]);
const vidOutPlayer = el("video", {
  class: "media-player",
  controls: "true",
  playsinline: "true",
});
vidOutPlayer.style.display = "none";
vidOutPlayer.style.marginTop = "12px";

const vidTrimmerInst = createVideoTrimmer(vidTrimmer, {
  durationMs: 30024,
  trimStartMs: 0,
  trimEndMs: 10000,
});
const vidCtrl = vidTrimmerInst.controller;
vidCtrl.bindTrimHandle(vidHStart, "start", () =>
  vidTrimmer.getBoundingClientRect(),
);
vidCtrl.bindTrimHandle(vidHEnd, "end", () =>
  vidTrimmer.getBoundingClientRect(),
);
vidCtrl.store.subscribe(() => {
  const st = vidCtrl.store.getSnapshot();
  const dur = Math.max(1, st.durationMs);
  vidHStart.style.left = `${(st.trimStartMs / dur) * 100}%`;
  vidHEnd.style.left = `${(st.trimEndMs / dur) * 100}%`;
  vidSel.style.left = `${(st.trimStartMs / dur) * 100}%`;
  vidSel.style.width = `${Math.max(1, ((st.trimEndMs - st.trimStartMs) / dur) * 100)}%`;
});

let currentVidBytes: Uint8Array = new Uint8Array(0);
const btnTrimVid = el("button", { type: "button", class: "btn-primary" }, [
  "Trim MP4",
]);
const btnDemuxVid = el("button", { type: "button" }, ["Demux Audio Track"]);

btnTrimVid.addEventListener("click", async () => {
  const st = vidCtrl.store.getSnapshot();
  const res = await trimVideo(currentVidBytes, {
    startMs: st.trimStartMs,
    endMs: st.trimEndMs,
  });
  const copy = new Uint8Array(res.data.byteLength);
  copy.set(res.data);
  vidOutPlayer.src = URL.createObjectURL(
    new Blob([copy.buffer], { type: "video/mp4" }),
  );
  vidOutPlayer.style.display = "block";
  vidStatus.textContent = `Trimmed MP4: ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`;
});

btnDemuxVid.addEventListener("click", async () => {
  const res = await demuxAudioTrack(currentVidBytes, { trackIndex: 0 });
  downloadBytes(res.data, "demuxed-audio.m4a", "audio/mp4");
  vidStatus.textContent = `Demuxed AAC track: ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`;
});

vidStagePanel.append(
  el("h2", {}, ["Video Trimmer (sample_video.mp4)"]),
  vidPlayer,
  vidTrimmer,
  vidStatus,
  vidOutPlayer,
);
const vidControls = el("aside", { class: "panel" }, [
  el("h3", {}, ["MP4 Operations"]),
  el("div", { class: "toolbar-row" }, [btnTrimVid, btnDemuxVid]),
]);
vidSection.append(vidStagePanel, vidControls);

// --- AUDIO PANEL ---
const audSection = el("section", { class: "studio-grid" });
audSection.style.display = "none";
const audStagePanel = el("div", { class: "panel" });
const audPlayer = el("audio", {
  class: "media-player",
  src: "/__samples/sample-audio.mp4",
  controls: "true",
});
const audCanvas = el("canvas", {
  class: "waveform-canvas",
  width: "720",
  height: "112",
});
const audWaveWrap = el("div", {
  class: "timeline-track",
  "data-slot": "audio-waveform",
});
audWaveWrap.style.height = "112px";
const audHStart = el("button", {
  type: "button",
  "data-slot": "audio-trim-handle",
  "data-side": "start",
  "aria-label": "Trim start",
});
const audHEnd = el("button", {
  type: "button",
  "data-slot": "audio-trim-handle",
  "data-side": "end",
  "aria-label": "Trim end",
});
audWaveWrap.append(audCanvas, audHStart, audHEnd);
const audStatus = el("div", { class: "status-banner" }, [
  "Loading _sample/sample_audio.mp4…",
]);
const audOutPlayer = el("audio", { class: "media-player", controls: "true" });
audOutPlayer.style.display = "none";
audOutPlayer.style.marginTop = "12px";

const audTrimmerInst = createAudioTrimmer(audWaveWrap, {
  durationMs: 30022,
  trimStartMs: 0,
  trimEndMs: 15000,
});
const audCtrl = audTrimmerInst.controller;
audCtrl.bindTrimHandle(audHStart, "start", () =>
  audWaveWrap.getBoundingClientRect(),
);
audCtrl.bindTrimHandle(audHEnd, "end", () =>
  audWaveWrap.getBoundingClientRect(),
);
audCtrl.store.subscribe(() => {
  const st = audCtrl.store.getSnapshot();
  const dur = Math.max(1, st.durationMs);
  audHStart.style.left = `${(st.trimStartMs / dur) * 100}%`;
  audHEnd.style.left = `${(st.trimEndMs / dur) * 100}%`;
});

let currentAudBytes: Uint8Array = new Uint8Array(0);
const btnNormAud = el("button", { type: "button", class: "btn-primary" }, [
  "Normalize (-16 LUFS)",
]);
const btnSttAud = el("button", { type: "button" }, ["Split for STT"]);

btnNormAud.addEventListener("click", async () => {
  const res = await normalizeAudio(currentAudBytes, {
    targetLufs: -16,
    highPassHz: 80,
    format: "wav",
  });
  const copy = new Uint8Array(res.data.byteLength);
  copy.set(res.data);
  audOutPlayer.src = URL.createObjectURL(
    new Blob([copy.buffer], { type: "audio/wav" }),
  );
  audOutPlayer.style.display = "block";
  audStatus.textContent = `Normalized WAV: ${res.measurement.integratedLufs.toFixed(1)} LUFS (${formatBytes(res.byteLength)})`;
});

btnSttAud.addEventListener("click", async () => {
  const res = await splitAudioForStt(currentAudBytes, {
    maxChunkDurationMs: 10000,
    format: "wav",
  });
  audStatus.textContent = `Split into ${res.chunks.length} WAV chunks @ ${res.sampleRate} Hz`;
});

audStagePanel.append(
  el("h2", {}, ["Audio Waveform & EBU R128 (sample_audio.mp4)"]),
  audPlayer,
  audWaveWrap,
  audStatus,
  audOutPlayer,
);
const audControls = el("aside", { class: "panel" }, [
  el("h3", {}, ["DSP Pipeline"]),
  el("div", { class: "toolbar-row" }, [btnNormAud, btnSttAud]),
]);
audSection.append(audStagePanel, audControls);

shell.append(imgSection, vidSection, audSection);
app.append(shell);

function switchTab(target: "image" | "video" | "audio") {
  btnTabImg.setAttribute("data-active", String(target === "image"));
  btnTabVid.setAttribute("data-active", String(target === "video"));
  btnTabAud.setAttribute("data-active", String(target === "audio"));
  imgSection.style.display = target === "image" ? "grid" : "none";
  vidSection.style.display = target === "video" ? "grid" : "none";
  audSection.style.display = target === "audio" ? "grid" : "none";
}
btnTabImg.addEventListener("click", () => switchTab("image"));
btnTabVid.addEventListener("click", () => switchTab("video"));
btnTabAud.addEventListener("click", () => switchTab("audio"));

void generateStudioTestCardPng().then((b) =>
  setImageBytes(b, "Studio Test Card"),
);
void fetch("/__samples/sample-video.mp4")
  .then((r) => r.arrayBuffer())
  .then(async (ab) => {
    currentVidBytes = new Uint8Array(ab);
    const meta = await probeVideo(currentVidBytes);
    vidStatus.textContent = `sample_video.mp4: ${meta.width}x${meta.height} @ ${meta.fps.toFixed(0)}fps · ${formatMs(meta.durationMs)} · ${meta.keyframeTimestampsMs.length} keyframes`;
  });
void fetch("/__samples/sample-audio.mp4")
  .then((r) => r.arrayBuffer())
  .then(async (ab) => {
    currentAudBytes = new Uint8Array(ab);
    const meta = await probeAudio(currentAudBytes);
    const [peaks, loud] = await Promise.all([
      computeWaveformPeaks(currentAudBytes, { buckets: 160 }),
      measureLoudness(currentAudBytes),
    ]);
    const ctx = audCanvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#0a0f17";
      ctx.fillRect(0, 0, audCanvas.width, audCanvas.height);
      const mid = audCanvas.height / 2;
      const bw = audCanvas.width / peaks.buckets;
      ctx.fillStyle = "#7aa2ff";
      for (let i = 0; i < peaks.buckets; i += 1) {
        const p = Math.max(
          Math.abs(peaks.mins[i] ?? 0),
          Math.abs(peaks.maxs[i] ?? 0),
        );
        const bh = Math.max(2, p * (audCanvas.height * 0.85));
        ctx.fillRect(i * bw, mid - bh / 2, Math.max(1.5, bw - 1), bh);
      }
    }
    audStatus.textContent = `sample_audio.mp4: ${meta.sampleRate} Hz · ${meta.channels}ch · ${loud.integratedLufs.toFixed(1)} LUFS`;
  });
