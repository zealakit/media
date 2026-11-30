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
import {
  assignAudioToVideo,
  demuxAudioTrack,
  probeVideo,
  trimVideo,
  type AssignAudioFit,
  type AssignAudioMode,
} from "@zealakit/media-video";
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
const badgeOrig = el("span", { class: "compare-badge compare-badge-left" }, [
  "Original",
]);
const badgeAdj = el("span", { class: "compare-badge compare-badge-right" }, [
  "Adjusted",
]);
badgeOrig.style.display = "none";
badgeAdj.style.display = "none";
imgStage.append(imgOrig, imgOut, badgeOrig, badgeAdj, cropBox, cmpHandle);

const imgStatus = el("div", { class: "status-banner" }, [
  "Loading studio test card…",
]);
const imgControls = el("aside", { class: "panel" });
const btnApplyImg = el("button", { type: "button", class: "btn-primary" }, [
  "Apply Wasm Transform",
]);
const btnRedactImg = el("button", { type: "button" }, ["Redact PII"]);
const btnAiImg = el("button", { type: "button" }, ["Optimize for AI"]);
const btnDlImg = el("button", { type: "button" }, ["Download"]);
btnDlImg.disabled = true;

let adjBrightness = 0;
let adjContrast = 0;
let adjSaturation = 0;
let adjSharpen = 0;
let adjGrayscale = false;
let imgFormat: "webp" | "jpeg" | "png" = "webp";
const imgQuality = 86;

function makeSlider(
  label: string,
  min: number,
  max: number,
  step: number,
  initial: number,
  onChange: (val: number) => void,
) {
  const valSpan = el("span", {}, [initial.toFixed(2)]);
  const input = el("input", {
    type: "range",
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(initial),
  });
  input.addEventListener("input", () => {
    const v = Number(input.value);
    valSpan.textContent = v.toFixed(2);
    onChange(v);
  });
  return el("label", { class: "slider-row" }, [
    el("span", {}, [label]),
    input,
    valSpan,
  ]);
}

const imgStudio = createImageStudio(imgStage);
const imgCtrl = imgStudio.controller;
const syncImageStage = () => {
  const st = imgCtrl.store.getSnapshot();
  cropBox.style.left = `${st.crop.x * 100}%`;
  cropBox.style.top = `${st.crop.y * 100}%`;
  cropBox.style.width = `${st.crop.width * 100}%`;
  cropBox.style.height = `${st.crop.height * 100}%`;
  cmpHandle.style.left = `${st.comparePosition}%`;
  imgOut.style.clipPath = `inset(0 0 0 ${Math.round(st.comparePosition)}%)`;
};
syncImageStage();
imgCtrl.store.subscribe(syncImageStage);

let currentImgBytes: Uint8Array = new Uint8Array(0);
let currentImgOut: Uint8Array | null = null;

async function setImageBytes(bytes: Uint8Array, label: string) {
  const meta = await probeImage(bytes);
  currentImgBytes = bytes;
  currentImgOut = null;
  imgOut.style.display = "none";
  badgeOrig.style.display = "none";
  badgeAdj.style.display = "none";
  btnDlImg.disabled = true;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  imgOrig.src = URL.createObjectURL(
    new Blob([copy.buffer], { type: meta.mimeType }),
  );
  imgStatus.textContent = `${label}: ${meta.width}x${meta.height} ${meta.format.toUpperCase()} (${formatBytes(meta.byteLength)})`;
}

let transformSeq = 0;
let transformTimer: ReturnType<typeof setTimeout> | null = null;

async function runImageTransform() {
  if (currentImgBytes.byteLength === 0) return;
  const seq = ++transformSeq;
  imgStatus.textContent = "Running SIMD image pipeline…";
  const crop = imgCtrl.store.getSnapshot().crop;
  const res = await transformImage(currentImgBytes, {
    format: imgFormat,
    quality: imgQuality,
    adjustments: {
      brightness: adjBrightness,
      contrast: adjContrast,
      saturation: adjSaturation,
      sharpen: adjSharpen,
      grayscale: adjGrayscale,
    },
    crop: { ...crop, unit: "normalized" },
  });
  if (seq !== transformSeq) return;
  currentImgOut = res.data;
  const copy = new Uint8Array(res.data.byteLength);
  copy.set(res.data);
  imgOut.src = URL.createObjectURL(
    new Blob([copy.buffer], { type: res.mimeType }),
  );
  imgOut.style.display = "block";
  badgeOrig.style.display = "block";
  badgeAdj.style.display = "block";
  btnDlImg.disabled = false;
  imgStatus.textContent = `Rendered ${res.width}x${res.height} ${res.format.toUpperCase()} · ${formatBytes(res.byteLength)}`;
}

function scheduleTransform() {
  if (transformTimer) clearTimeout(transformTimer);
  transformTimer = setTimeout(() => {
    void runImageTransform();
  }, 150);
}

btnApplyImg.addEventListener("click", () => {
  void runImageTransform();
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

const btnGrayscale = el("button", { type: "button", "data-active": "false" }, [
  "Grayscale",
]);
btnGrayscale.addEventListener("click", () => {
  adjGrayscale = !adjGrayscale;
  btnGrayscale.setAttribute("data-active", String(adjGrayscale));
  scheduleTransform();
});

const fmtSelect = el("select", {}, [
  el("option", { value: "webp" }, ["WebP"]),
  el("option", { value: "jpeg" }, ["JPEG"]),
  el("option", { value: "png" }, ["PNG"]),
]);
fmtSelect.addEventListener("change", () => {
  imgFormat = fmtSelect.value as "webp" | "jpeg" | "png";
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
  el("div", { class: "control-group" }, [
    el("h3", {}, ["SIMD Adjustments"]),
    makeSlider("Brightness", -0.6, 0.6, 0.05, 0, (v) => {
      adjBrightness = v;
      scheduleTransform();
    }),
    makeSlider("Contrast", -0.6, 0.6, 0.05, 0, (v) => {
      adjContrast = v;
      scheduleTransform();
    }),
    makeSlider("Saturation", -1, 1, 0.05, 0, (v) => {
      adjSaturation = v;
      scheduleTransform();
    }),
    makeSlider("Sharpen", 0, 1, 0.1, 0, (v) => {
      adjSharpen = v;
      scheduleTransform();
    }),
    el("div", { class: "toolbar-row" }, [btnGrayscale, fmtSelect]),
  ]),
  el("div", { class: "control-group" }, [
    el("h3", {}, ["Actions"]),
    el("div", { class: "toolbar-row" }, [
      btnApplyImg,
      btnRedactImg,
      btnAiImg,
      btnDlImg,
    ]),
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
const syncVideoTrack = () => {
  const st = vidCtrl.store.getSnapshot();
  const dur = Math.max(1, st.durationMs);
  vidHStart.style.left = `${(st.trimStartMs / dur) * 100}%`;
  vidHEnd.style.left = `${(st.trimEndMs / dur) * 100}%`;
  vidSel.style.left = `${(st.trimStartMs / dur) * 100}%`;
  vidSel.style.width = `${Math.max(1, ((st.trimEndMs - st.trimStartMs) / dur) * 100)}%`;
};
syncVideoTrack();
vidCtrl.store.subscribe(syncVideoTrack);

let currentVidBytes: Uint8Array = new Uint8Array(0);
let currentAudBytes: Uint8Array = new Uint8Array(0);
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

const assignModeSel = el("select", {}, [
  el("option", { value: "replace" }, ["Replace Audio"]),
  el("option", { value: "add" }, ["Add Audio Track"]),
]);
const assignFitSel = el("select", {}, [
  el("option", { value: "trim-audio" }, ["Trim Audio"]),
  el("option", { value: "loop-audio" }, ["Loop Audio"]),
  el("option", { value: "shortest" }, ["Shortest"]),
  el("option", { value: "keep-all" }, ["Keep All"]),
]);
let customAssignAudBytes: Uint8Array | null = null;
const assignAudInput = el("input", {
  type: "file",
  accept: "audio/*,video/mp4",
});
assignAudInput.addEventListener("change", async () => {
  const f = assignAudInput.files?.[0];
  if (f) {
    customAssignAudBytes = new Uint8Array(await f.arrayBuffer());
    vidStatus.textContent = `Loaded audio source: ${f.name}`;
  }
});
const btnAssignAud = el("button", { type: "button" }, [
  "Assign Audio to Video",
]);
btnAssignAud.addEventListener("click", async () => {
  const audioSrc = customAssignAudBytes ?? currentAudBytes;
  if (currentVidBytes.byteLength === 0 || audioSrc.byteLength === 0) return;
  const mode = assignModeSel.value as AssignAudioMode;
  const fit = assignFitSel.value as AssignAudioFit;
  vidStatus.textContent = "Assigning audio to video…";
  try {
    const res = await assignAudioToVideo(currentVidBytes, audioSrc, {
      mode,
      fit,
    });
    const copy = new Uint8Array(res.data.byteLength);
    copy.set(res.data);
    if (vidOutPlayer.src.startsWith("blob:")) {
      URL.revokeObjectURL(vidOutPlayer.src);
    }
    vidOutPlayer.src = URL.createObjectURL(
      new Blob([copy.buffer], { type: "video/mp4" }),
    );
    vidOutPlayer.style.display = "block";
    vidStatus.textContent = `Assigned audio (${mode}, ${fit}): ${res.audioTrackCount} track(s) · ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`;
  } catch (e) {
    vidStatus.textContent = `Assign audio failed: ${String(e)}`;
  }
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
  el("h3", {}, ["Assign / Replace Audio"]),
  el("div", { class: "toolbar-row" }, [assignModeSel, assignFitSel]),
  el("div", { class: "toolbar-row" }, [assignAudInput, btnAssignAud]),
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
const syncAudioTrack = () => {
  const st = audCtrl.store.getSnapshot();
  const dur = Math.max(1, st.durationMs);
  audHStart.style.left = `${(st.trimStartMs / dur) * 100}%`;
  audHEnd.style.left = `${(st.trimEndMs / dur) * 100}%`;
};
syncAudioTrack();
audCtrl.store.subscribe(syncAudioTrack);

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
