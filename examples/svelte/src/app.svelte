<script lang="ts">
  import { AudioRoot, AudioTrimHandle, AudioWaveform } from "@zealakit/media-audio-svelte";
  import {
    ImageCompareHandle,
    ImageCropBox,
    ImageCropHandle,
    ImageRoot,
  } from "@zealakit/media-image-svelte";
  import { VideoRoot, VideoTrimHandle, VideoTrimmer } from "@zealakit/media-video-svelte";
</script>

<main>
  <h1>@zealakit/media — Svelte 5 Headless Studio</h1>
  <section class="panel">
    <h2>Image Studio</h2>
    <ImageRoot>
      <ImageCropBox>
        <ImageCropHandle handle="nw" />
        <ImageCropHandle handle="se" />
      </ImageCropBox>
      <ImageCompareHandle />
    </ImageRoot>
  </section>
  <section class="panel">
    <h2>Video Trimmer</h2>
    <VideoRoot durationMs={12000} trimStartMs={1000} trimEndMs={9000}>
      <VideoTrimmer>
        <VideoTrimHandle side="start">Start</VideoTrimHandle>
        <VideoTrimHandle side="end">End</VideoTrimHandle>
      </VideoTrimmer>
    </VideoRoot>
  </section>
  <section class="panel">
    <h2>Audio Trimmer</h2>
    <AudioRoot durationMs={12000} trimStartMs={1000} trimEndMs={8000}>
      <AudioWaveform>
        <AudioTrimHandle side="start">Start</AudioTrimHandle>
        <AudioTrimHandle side="end">End</AudioTrimHandle>
      </AudioWaveform>
    </AudioRoot>
  </section>
</main>
