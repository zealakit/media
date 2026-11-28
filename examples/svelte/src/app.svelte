<script lang="ts">
  import { onMount } from "svelte";
  import {
    computeWaveformPeaks,
    measureLoudness,
    normalizeAudio,
    probeAudio,
    registerAudioContainerDecoder,
  } from "@zealakit/media-audio";
  import { AudioRoot, AudioTrimHandle, AudioWaveform } from "@zealakit/media-audio-svelte";
  import {
    optimizeImageForAi,
    probeImage,
    redactImageRegions,
    transformImage,
  } from "@zealakit/media-image";
  import {
    ImageCompareHandle,
    ImageCropBox,
    ImageCropHandle,
    ImageRoot,
  } from "@zealakit/media-image-svelte";
  import { demuxAudioTrack, probeVideo, trimVideo } from "@zealakit/media-video";
  import { VideoRoot, VideoTrimHandle, VideoTrimmer } from "@zealakit/media-video-svelte";
  import {
    decodeAudioContainerToWav,
    downloadBytes,
    formatBytes,
    formatMs,
    generateStudioTestCardPng,
  } from "../../shared/studio-helpers.js";

  let tab = $state<"image" | "video" | "audio">("image");
  let imgBytes = $state<Uint8Array>(new Uint8Array(0));
  let imgOrigUrl = $state("");
  let imgOutUrl = $state("");
  let imgStatus = $state("Loading studio test card…");

  let vidBytes = $state<Uint8Array>(new Uint8Array(0));
  let vidOutUrl = $state("");
  let vidDuration = $state(30024);
  let vidStatus = $state("Loading _sample/sample_video.mp4…");

  let audBytes = $state<Uint8Array>(new Uint8Array(0));
  let audOutUrl = $state("");
  let audDuration = $state(30022);
  let audStatus = $state("Loading _sample/sample_audio.mp4…");
  let waveCanvas = $state<HTMLCanvasElement | null>(null);

  onMount(async () => {
    registerAudioContainerDecoder(decodeAudioContainerToWav);

    const card = await generateStudioTestCardPng();
    imgBytes = card;
    imgOrigUrl = URL.createObjectURL(new Blob([card.slice().buffer], { type: "image/png" }));
    const im = await probeImage(card);
    imgStatus = `Studio Test Card: ${im.width}x${im.height} (${formatBytes(im.byteLength)})`;

    const vResp = await fetch("/__samples/sample-video.mp4");
    const vBuf = new Uint8Array(await vResp.arrayBuffer());
    vidBytes = vBuf;
    const vm = await probeVideo(vBuf);
    vidDuration = vm.durationMs;
    vidStatus = `sample_video.mp4: ${vm.width}x${vm.height} @ ${vm.fps.toFixed(0)}fps · ${vm.keyframeTimestampsMs.length} keyframes`;

    const aResp = await fetch("/__samples/sample-audio.mp4");
    const aBuf = new Uint8Array(await aResp.arrayBuffer());
    audBytes = aBuf;
    const am = await probeAudio(aBuf);
    audDuration = am.durationMs;
    const [peaks, loud] = await Promise.all([
      computeWaveformPeaks(aBuf, { buckets: 160 }),
      measureLoudness(aBuf),
    ]);
    if (waveCanvas) {
      const ctx = waveCanvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#0a0f17";
        ctx.fillRect(0, 0, waveCanvas.width, waveCanvas.height);
        ctx.fillStyle = "#7aa2ff";
        const mid = waveCanvas.height / 2;
        const bw = waveCanvas.width / peaks.buckets;
        for (let i = 0; i < peaks.buckets; i += 1) {
          const p = Math.max(Math.abs(peaks.mins[i] ?? 0), Math.abs(peaks.maxs[i] ?? 0));
          const bh = Math.max(2, p * (waveCanvas.height * 0.85));
          ctx.fillRect(i * bw, mid - bh / 2, Math.max(1.5, bw - 1), bh);
        }
      }
    }
    audStatus = `sample_audio.mp4: ${am.sampleRate} Hz · ${loud.integratedLufs.toFixed(1)} LUFS`;
  });

  async function runImageTransform() {
    const res = await transformImage(imgBytes, { format: "webp", quality: 85, adjustments: { contrast: 0.25, sharpen: 0.3 } });
    imgOutUrl = URL.createObjectURL(new Blob([res.data.slice().buffer], { type: res.mimeType }));
    imgStatus = `Transformed WEBP: ${res.width}x${res.height} (${formatBytes(res.byteLength)})`;
  }

  async function runImageRedact() {
    const res = await redactImageRegions(
      imgBytes,
      [{ x: 0.05, y: 0.2, width: 0.44, height: 0.35, unit: "ratio", mode: "pixelate", blockSizePx: 14 }],
      { format: "webp" },
    );
    imgOutUrl = URL.createObjectURL(new Blob([res.data.slice().buffer], { type: res.mimeType }));
    imgStatus = `Redacted PII (${formatBytes(res.byteLength)})`;
  }

  async function runImageAi() {
    const res = await optimizeImageForAi(imgBytes, { maxLongEdge: 768, preset: "vision-high" });
    imgOutUrl = URL.createObjectURL(new Blob([res.data.slice().buffer], { type: res.mimeType }));
    imgStatus = `AI Vision Ready: Q${res.qualityUsed} (${formatBytes(res.byteLength)})`;
  }

  async function runTrimVideo() {
    const res = await trimVideo(vidBytes, { startMs: 0, endMs: 8000 });
    vidOutUrl = URL.createObjectURL(new Blob([res.data.slice().buffer], { type: "video/mp4" }));
    vidStatus = `Trimmed MP4: ${formatMs(res.durationMs)} (${formatBytes(res.byteLength)})`;
  }

  async function runDemux() {
    const res = await demuxAudioTrack(vidBytes, { trackIndex: 0 });
    downloadBytes(res.data, "svelte-demuxed.m4a", "audio/mp4");
    vidStatus = `Demuxed AAC track (${formatBytes(res.byteLength)})`;
  }

  async function runNormalizeAudio() {
    const res = await normalizeAudio(audBytes, { targetLufs: -16, highPassHz: 80, format: "wav" });
    audOutUrl = URL.createObjectURL(new Blob([res.data.slice().buffer], { type: "audio/wav" }));
    audStatus = `Normalized WAV: ${res.measurement.integratedLufs.toFixed(1)} LUFS (${formatBytes(res.byteLength)})`;
  }
</script>

<main class="studio-shell">
  <header class="masthead">
    <div>
      <p class="eyebrow">@zealakit/media · Svelte 5 Runes</p>
      <h1>Media Studio Showcase</h1>
      <p class="lede">Svelte 5 headless primitives powered by Rust/Wasm and _sample assets.</p>
    </div>
    <div class="tab-bar">
      <button type="button" data-active={tab === "image"} onclick={() => (tab = "image")}>Image Studio</button>
      <button type="button" data-active={tab === "video"} onclick={() => (tab = "video")}>Video Studio</button>
      <button type="button" data-active={tab === "audio"} onclick={() => (tab = "audio")}>Audio Studio</button>
    </div>
  </header>

  {#if tab === "image"}
    <section class="studio-grid">
      <div class="panel">
        <h2>Interactive Crop & Compare</h2>
        <div class="image-stage">
          <ImageRoot>
            {#if imgOrigUrl}<img src={imgOrigUrl} alt="Original" />{/if}
            {#if imgOutUrl}<img src={imgOutUrl} alt="Output" style="clip-path: inset(0 0 0 50%);" />{/if}
            <ImageCropBox>
              <ImageCropHandle handle="nw" />
              <ImageCropHandle handle="se" />
            </ImageCropBox>
            <div style="position: absolute; inset: 0; left: 50%; pointer-events: none;">
              <ImageCompareHandle />
            </div>
          </ImageRoot>
        </div>
        <div class="status-banner">{imgStatus}</div>
      </div>
      <aside class="panel">
        <h3>Wasm Operations</h3>
        <div class="toolbar-row">
          <button type="button" class="btn-primary" onclick={() => void runImageTransform()}>Apply WebP</button>
          <button type="button" onclick={() => void runImageRedact()}>Redact PII</button>
          <button type="button" onclick={() => void runImageAi()}>Optimize AI</button>
        </div>
      </aside>
    </section>
  {:else if tab === "video"}
    <section class="studio-grid">
      <div class="panel">
        <h2>Video Trimmer (sample_video.mp4)</h2>
        <video class="media-player" src="/__samples/sample-video.mp4" controls playsinline></video>
        <VideoRoot durationMs={vidDuration} trimStartMs={0} trimEndMs={8000}>
          <div class="timeline-track">
            <VideoTrimmer>
              <VideoTrimHandle side="start" />
              <VideoTrimHandle side="end" />
            </VideoTrimmer>
          </div>
        </VideoRoot>
        <div class="status-banner">{vidStatus}</div>
        {#if vidOutUrl}
          <video class="media-player" src={vidOutUrl} controls playsinline style="margin-top: 12px;"></video>
        {/if}
      </div>
      <aside class="panel">
        <h3>MP4 Operations</h3>
        <div class="toolbar-row">
          <button type="button" class="btn-primary" onclick={() => void runTrimVideo()}>Trim 0-8s MP4</button>
          <button type="button" onclick={() => void runDemux()}>Demux Audio</button>
        </div>
      </aside>
    </section>
  {:else}
    <section class="studio-grid">
      <div class="panel">
        <h2>Audio Waveform & Loudness (sample_audio.mp4)</h2>
        <audio class="media-player" src="/__samples/sample-audio.mp4" controls style="margin-bottom: 12px;"></audio>
        <AudioRoot durationMs={audDuration} trimStartMs={0} trimEndMs={15000}>
          <div class="timeline-track" style="height: 112px;">
            <AudioWaveform durationMs={audDuration}>
              <canvas bind:this={waveCanvas} class="waveform-canvas" width="720" height="112"></canvas>
              <AudioTrimHandle side="start" />
              <AudioTrimHandle side="end" />
            </AudioWaveform>
          </div>
        </AudioRoot>
        <div class="status-banner">{audStatus}</div>
        {#if audOutUrl}
          <audio class="media-player" src={audOutUrl} controls style="margin-top: 12px;"></audio>
        {/if}
      </div>
      <aside class="panel">
        <h3>DSP Pipeline</h3>
        <div class="toolbar-row">
          <button type="button" class="btn-primary" onclick={() => void runNormalizeAudio()}>Normalize -16 LUFS</button>
        </div>
      </aside>
    </section>
  {/if}
</main>
