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

export function App() {
  return (
    <main>
      <h1>@zealakit/media — React Headless Studio</h1>
      <section className="panel">
        <h2>Image Studio (with asChild)</h2>
        <ImageRoot asChild>
          <section aria-label="Custom image studio">
            <ImageCropBox>
              <ImageCropHandle handle="nw" />
              <ImageCropHandle handle="ne" />
              <ImageCropHandle handle="sw" />
              <ImageCropHandle handle="se" />
            </ImageCropBox>
            <ImageCompareHandle />
          </section>
        </ImageRoot>
      </section>
      <section className="panel">
        <h2>Video Trimmer</h2>
        <VideoRoot durationMs={15000} trimStartMs={1500} trimEndMs={12000}>
          <VideoTrimmer>
            <VideoTrimHandle side="start">Start</VideoTrimHandle>
            <VideoTrimHandle side="end">End</VideoTrimHandle>
          </VideoTrimmer>
        </VideoRoot>
      </section>
      <section className="panel">
        <h2>Audio Trimmer</h2>
        <AudioRoot durationMs={15000} trimStartMs={1000} trimEndMs={10000}>
          <AudioWaveform>
            <AudioTrimHandle side="start">Start</AudioTrimHandle>
            <AudioTrimHandle side="end">End</AudioTrimHandle>
          </AudioWaveform>
        </AudioRoot>
      </section>
    </main>
  );
}
