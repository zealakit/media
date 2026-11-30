/* oxlint-disable next/no-img-element */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  initAudioWasm,
  measureLoudness,
  normalizeAudio,
  probeAudio,
  registerAudioContainerDecoder,
} from "@zealakit/media-audio";
import {
  AudioRoot,
  AudioTrimHandle,
  AudioWaveform,
} from "@zealakit/media-audio-react";
import {
  initImageWasm,
  optimizeImageForAi,
  probeImage,
  transformImage,
} from "@zealakit/media-image";
import {
  ImageCompareHandle,
  ImageCropBox,
  ImageCropHandle,
  ImageRoot,
  useImageState,
} from "@zealakit/media-image-react";
import {
  assignAudioToVideo,
  initVideoWasm,
  probeVideo,
  trimVideo,
  type AssignAudioFit,
  type AssignAudioMode,
} from "@zealakit/media-video";
import {
  VideoRoot,
  VideoTrimHandle,
  VideoTrimmer,
} from "@zealakit/media-video-react";
import {
  decodeAudioContainerToWav,
  formatBytes,
  formatMs,
  generateStudioTestCardPng,
} from "../../../shared/studio-helpers.js";

function ImageCompareSync({
  onChange,
}: {
  readonly onChange: (pos: number) => void;
}) {
  const st = useImageState();
  useEffect(() => {
    onChange(st.comparePosition);
  }, [st.comparePosition, onChange]);
  return null;
}

export function MediaStudioClient() {
  const [tab, setTab] = useState<"image" | "video" | "audio">("image");
  const [imgBytes, setImgBytes] = useState<Uint8Array>(new Uint8Array(0));
  const [imgOrigUrl, setImgOrigUrl] = useState("");
  const [imgOutUrl, setImgOutUrl] = useState("");
  const [imgStatus, setImgStatus] = useState("Initializing Wasm…");
  const [comparePos, setComparePos] = useState(50);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [saturation, setSaturation] = useState(0);
  const [sharpen, setSharpen] = useState(0);
  const [grayscale, setGrayscale] = useState(false);
  const [imgFormat, setImgFormat] = useState<"webp" | "jpeg" | "png">("webp");
  const transformSeqRef = useRef(0);
  const prevActiveEditsRef = useRef(false);

  const [vidBytes, setVidBytes] = useState<Uint8Array>(new Uint8Array(0));
  const [vidOutUrl, setVidOutUrl] = useState("");
  const [vidStatus, setVidStatus] = useState("Loading sample_video.mp4…");
  const [assignMode, setAssignMode] = useState<AssignAudioMode>("replace");
  const [assignFit, setAssignFit] = useState<AssignAudioFit>("trim-audio");
  const [assignAudBytes, setAssignAudBytes] = useState<Uint8Array | null>(null);

  const [audBytes, setAudBytes] = useState<Uint8Array>(new Uint8Array(0));
  const [audOutUrl, setAudOutUrl] = useState("");
  const [audStatus, setAudStatus] = useState("Loading sample_audio.mp4…");

  useEffect(() => {
    registerAudioContainerDecoder(decodeAudioContainerToWav);
    void (async () => {
      await Promise.all([
        initImageWasm("/api/wasm?name=image", "/api/wasm?name=avif"),
        initVideoWasm("/api/wasm?name=video"),
        initAudioWasm("/api/wasm?name=audio"),
      ]);
      const card = await generateStudioTestCardPng();
      setImgBytes(card);
      setImgOrigUrl(
        URL.createObjectURL(
          new Blob([card.slice().buffer], { type: "image/png" }),
        ),
      );
      const im = await probeImage(card);
      setImgStatus(
        `Studio Test Card: ${im.width}x${im.height} (${formatBytes(im.byteLength)})`,
      );

      const vResp = await fetch("/api/samples?name=video");
      const vBuf = new Uint8Array(await vResp.arrayBuffer());
      setVidBytes(vBuf);
      const vm = await probeVideo(vBuf);
      setVidStatus(
        `sample_video.mp4: ${vm.width}x${vm.height} @ ${vm.fps.toFixed(0)}fps · ${vm.keyframeTimestampsMs.length} keyframes`,
      );

      const aResp = await fetch("/api/samples?name=audio");
      const aBuf = new Uint8Array(await aResp.arrayBuffer());
      setAudBytes(aBuf);
      const [am, loud] = await Promise.all([
        probeAudio(aBuf),
        measureLoudness(aBuf),
      ]);
      setAudStatus(
        `sample_audio.mp4: ${am.sampleRate} Hz · ${loud.integratedLufs.toFixed(1)} LUFS`,
      );
    })();
  }, []);

  const runImageTransform = useCallback(async () => {
    if (imgBytes.byteLength === 0) return;
    const seq = ++transformSeqRef.current;
    setImgStatus("Running SIMD image pipeline…");
    const res = await transformImage(imgBytes, {
      format: imgFormat,
      quality: 85,
      adjustments: {
        brightness,
        contrast,
        saturation,
        sharpen,
        grayscale,
      },
    });
    if (seq !== transformSeqRef.current) return;
    setImgOutUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(
        new Blob([res.data.slice().buffer], { type: res.mimeType }),
      );
    });
    setImgStatus(
      `Rendered ${res.width}x${res.height} ${res.format.toUpperCase()} (${formatBytes(res.byteLength)})`,
    );
  }, [
    imgBytes,
    imgFormat,
    brightness,
    contrast,
    saturation,
    sharpen,
    grayscale,
  ]);

  const hasActiveEdits =
    brightness !== 0 ||
    contrast !== 0 ||
    saturation !== 0 ||
    sharpen !== 0 ||
    grayscale;

  useEffect(() => {
    if (imgBytes.byteLength === 0) return;
    if (!hasActiveEdits) {
      if (prevActiveEditsRef.current) {
        prevActiveEditsRef.current = false;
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
  }, [imgBytes, hasActiveEdits, runImageTransform]);

  return (
    <main className="studio-shell">
      <header className="masthead">
        <div>
          <p className="eyebrow">@zealakit/media · Next.js App Router</p>
          <h1>Media Studio Showcase</h1>
          <p className="lede">
            Client-side Wasm served via App Router API routes with _sample/
            media.
          </p>
        </div>
        <div className="tab-bar">
          <button
            type="button"
            data-active={tab === "image"}
            onClick={() => setTab("image")}
          >
            Image Studio
          </button>
          <button
            type="button"
            data-active={tab === "video"}
            onClick={() => setTab("video")}
          >
            Video Studio
          </button>
          <button
            type="button"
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
            <h2>Image Crop & Compare</h2>
            <ImageRoot className="image-stage">
              <ImageCompareSync onChange={setComparePos} />
              {imgOrigUrl && <img src={imgOrigUrl} alt="Original" />}
              {imgOutUrl && (
                <>
                  <img
                    src={imgOutUrl}
                    alt="Output"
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
                <ImageCropHandle handle="se" />
              </ImageCropBox>
              <ImageCompareHandle />
            </ImageRoot>
            <div className="status-banner">{imgStatus}</div>
          </div>
          <aside className="panel">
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
              </div>
            </div>
            <div className="control-group">
              <h3>Actions</h3>
              <div className="toolbar-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void runImageTransform()}
                >
                  Apply Wasm Transform
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await optimizeImageForAi(imgBytes, {
                      maxLongEdge: 768,
                      preset: "vision-high",
                    });
                    setImgOutUrl(
                      URL.createObjectURL(
                        new Blob([res.data.slice().buffer], {
                          type: res.mimeType,
                        }),
                      ),
                    );
                    setImgStatus(
                      `AI Vision: Q${res.qualityUsed} (${formatBytes(res.byteLength)})`,
                    );
                  }}
                >
                  Optimize AI
                </button>
              </div>
            </div>
          </aside>
        </section>
      )}

      {tab === "video" && (
        <section className="studio-grid">
          <div className="panel">
            <h2>Video Trimmer</h2>
            <video
              className="media-player"
              src="/api/samples?name=video"
              controls
              playsInline
            >
              <track kind="captions" />
            </video>
            <VideoRoot durationMs={30024} trimStartMs={0} trimEndMs={8000}>
              <VideoTrimmer className="timeline-track">
                <VideoTrimHandle side="start" />
                <VideoTrimHandle side="end" />
              </VideoTrimmer>
            </VideoRoot>
            <div className="status-banner">{vidStatus}</div>
            {vidOutUrl && (
              <video
                className="media-player"
                src={vidOutUrl}
                controls
                playsInline
                style={{ marginTop: 12 }}
              >
                <track kind="captions" />
              </video>
            )}
          </div>
          <aside className="panel">
            <h3>MP4 Operations</h3>
            <button
              type="button"
              className="btn-primary"
              onClick={async () => {
                const res = await trimVideo(vidBytes, {
                  startMs: 0,
                  endMs: 8000,
                });
                setVidOutUrl(
                  URL.createObjectURL(
                    new Blob([res.data.slice().buffer], { type: "video/mp4" }),
                  ),
                );
                setVidStatus(
                  `Trimmed MP4: ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`,
                );
              }}
            >
              Trim 0-8s MP4
            </button>

            <h3 style={{ marginTop: "16px" }}>Assign / Replace Audio</h3>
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
                onChange={(e) => setAssignFit(e.target.value as AssignAudioFit)}
              >
                <option value="trim-audio">Trim Audio</option>
                <option value="loop-audio">Loop Audio</option>
                <option value="shortest">Shortest</option>
                <option value="keep-all">Keep All</option>
              </select>
            </div>
            <div className="toolbar-row" style={{ marginTop: "8px" }}>
              <input
                type="file"
                accept="audio/*,video/mp4"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setAssignAudBytes(new Uint8Array(await f.arrayBuffer()));
                    setVidStatus(`Loaded audio source: ${f.name}`);
                  }
                }}
              />
              <button
                type="button"
                onClick={async () => {
                  const audioSrc = assignAudBytes ?? audBytes;
                  if (vidBytes.byteLength === 0 || audioSrc.byteLength === 0) {
                    return;
                  }
                  setVidStatus("Assigning audio to video…");
                  try {
                    const res = await assignAudioToVideo(vidBytes, audioSrc, {
                      mode: assignMode,
                      fit: assignFit,
                    });
                    setVidOutUrl((prev) => {
                      if (prev.startsWith("blob:")) URL.revokeObjectURL(prev);
                      return URL.createObjectURL(
                        new Blob([res.data.slice().buffer], {
                          type: "video/mp4",
                        }),
                      );
                    });
                    setVidStatus(
                      `Assigned audio (${assignMode}, ${assignFit}): ${res.audioTrackCount} track(s) · ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`,
                    );
                  } catch (err) {
                    setVidStatus(`Assign audio failed: ${String(err)}`);
                  }
                }}
              >
                Assign Audio to Video
              </button>
            </div>
          </aside>
        </section>
      )}

      {tab === "audio" && (
        <section className="studio-grid">
          <div className="panel">
            <h2>Audio Studio</h2>
            <audio
              className="media-player"
              src="/api/samples?name=audio"
              controls
              style={{ marginBottom: 12 }}
            >
              <track kind="captions" />
            </audio>
            <AudioRoot durationMs={30022} trimStartMs={0} trimEndMs={15000}>
              <AudioWaveform className="timeline-track" durationMs={30022}>
                <AudioTrimHandle side="start" />
                <AudioTrimHandle side="end" />
              </AudioWaveform>
            </AudioRoot>
            <div className="status-banner">{audStatus}</div>
            {audOutUrl && (
              <audio
                className="media-player"
                src={audOutUrl}
                controls
                style={{ marginTop: 12 }}
              >
                <track kind="captions" />
              </audio>
            )}
          </div>
          <aside className="panel">
            <h3>DSP</h3>
            <button
              type="button"
              className="btn-primary"
              onClick={async () => {
                const res = await normalizeAudio(audBytes, {
                  targetLufs: -16,
                  highPassHz: 80,
                  format: "wav",
                });
                setAudOutUrl(
                  URL.createObjectURL(
                    new Blob([res.data.slice().buffer], { type: "audio/wav" }),
                  ),
                );
                setAudStatus(
                  `Normalized WAV: ${res.measurement.integratedLufs.toFixed(1)} LUFS (${formatBytes(res.byteLength)})`,
                );
              }}
            >
              Normalize -16 LUFS
            </button>
          </aside>
        </section>
      )}
    </main>
  );
}
