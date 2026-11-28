/* oxlint-disable next/no-img-element */
"use client";

import { useEffect, useState } from "react";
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
} from "@zealakit/media-image-react";
import { initVideoWasm, probeVideo, trimVideo } from "@zealakit/media-video";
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

export function MediaStudioClient() {
  const [tab, setTab] = useState<"image" | "video" | "audio">("image");
  const [imgBytes, setImgBytes] = useState<Uint8Array>(new Uint8Array(0));
  const [imgOrigUrl, setImgOrigUrl] = useState("");
  const [imgOutUrl, setImgOutUrl] = useState("");
  const [imgStatus, setImgStatus] = useState("Initializing Wasm…");

  const [vidBytes, setVidBytes] = useState<Uint8Array>(new Uint8Array(0));
  const [vidOutUrl, setVidOutUrl] = useState("");
  const [vidStatus, setVidStatus] = useState("Loading sample_video.mp4…");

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
              {imgOrigUrl && <img src={imgOrigUrl} alt="Original" />}
              {imgOutUrl && (
                <img
                  src={imgOutUrl}
                  alt="Output"
                  style={{ clipPath: "inset(0 0 0 50%)" }}
                />
              )}
              <ImageCropBox>
                <ImageCropHandle handle="nw" />
                <ImageCropHandle handle="se" />
              </ImageCropBox>
              <ImageCompareHandle style={{ left: "50%" }} />
            </ImageRoot>
            <div className="status-banner">{imgStatus}</div>
          </div>
          <aside className="panel">
            <h3>Actions</h3>
            <div className="toolbar-row">
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  const res = await transformImage(imgBytes, {
                    format: "webp",
                    quality: 85,
                    adjustments: { contrast: 0.25 },
                  });
                  setImgOutUrl(
                    URL.createObjectURL(
                      new Blob([res.data.slice().buffer], {
                        type: res.mimeType,
                      }),
                    ),
                  );
                  setImgStatus(
                    `Transformed WEBP (${formatBytes(res.byteLength)})`,
                  );
                }}
              >
                Apply WebP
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
                <VideoTrimHandle side="start" style={{ left: "0%" }} />
                <VideoTrimHandle side="end" style={{ left: "26%" }} />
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
                <AudioTrimHandle side="start" style={{ left: "0%" }} />
                <AudioTrimHandle side="end" style={{ left: "50%" }} />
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
