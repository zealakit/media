import {
  AudioRoot,
  AudioTrimHandle,
  AudioWaveform,
} from "@zealakit/media-audio-react";
import {
  ImageCompareHandle,
  ImageCropBox,
  ImageCropHandle,
  ImageRoot,
} from "@zealakit/media-image-react";
import {
  VideoRoot,
  VideoTrimHandle,
  VideoTrimmer,
} from "@zealakit/media-video-react";

// Server Component directly composing @zealakit/media-*-react primitives:
// works because leaf primitives carry "use client" internally.
export default function Page() {
  return (
    <main>
      <h1>@zealakit/media — Next.js App Router</h1>
      <ImageRoot asChild>
        <section aria-label="Image studio">
          <ImageCropBox>
            <ImageCropHandle handle="nw" />
            <ImageCropHandle handle="se" />
          </ImageCropBox>
          <ImageCompareHandle />
        </section>
      </ImageRoot>
      <VideoRoot durationMs={12000} trimStartMs={1000} trimEndMs={9000}>
        <VideoTrimmer>
          <VideoTrimHandle side="start">Start</VideoTrimHandle>
          <VideoTrimHandle side="end">End</VideoTrimHandle>
        </VideoTrimmer>
      </VideoRoot>
      <AudioRoot durationMs={12000} trimStartMs={1000} trimEndMs={8000}>
        <AudioWaveform>
          <AudioTrimHandle side="start">Start</AudioTrimHandle>
          <AudioTrimHandle side="end">End</AudioTrimHandle>
        </AudioWaveform>
      </AudioRoot>
    </main>
  );
}
