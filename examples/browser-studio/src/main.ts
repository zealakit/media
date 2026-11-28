import { createImageStudio } from "@zealakit/media-image-vanilla";
import { createVideoTrimmer } from "@zealakit/media-video-vanilla";
import { createAudioTrimmer } from "@zealakit/media-audio-vanilla";

export function mountMediaDemo(
  imageRoot: HTMLElement,
  videoRoot: HTMLElement,
  audioRoot: HTMLElement,
): () => void {
  const img = createImageStudio(imageRoot);
  const vid = createVideoTrimmer(videoRoot, { durationMs: 10000 });
  const aud = createAudioTrimmer(audioRoot, { durationMs: 10000 });
  return () => {
    img.destroy();
    vid.destroy();
    aud.destroy();
  };
}
