import "./styles.css";
import { createAudioTrimmer } from "@zealakit/media-audio-vanilla";
import { createImageStudio } from "@zealakit/media-image-vanilla";
import { createVideoTrimmer } from "@zealakit/media-video-vanilla";

const imageEl = document.getElementById("image-studio");
const videoEl = document.getElementById("video-trimmer");
const audioEl = document.getElementById("audio-trimmer");

if (imageEl !== null) {
  createImageStudio(imageEl);
}
if (videoEl !== null) {
  createVideoTrimmer(videoEl, {
    durationMs: 12000,
    trimStartMs: 1000,
    trimEndMs: 9000,
  });
}
if (audioEl !== null) {
  const audio = createAudioTrimmer(audioEl, {
    durationMs: 12000,
    trimStartMs: 1000,
    trimEndMs: 8000,
    waveformBarColor: "#2563eb",
  });
  const samples = new Float32Array(48);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = 0.25 + 0.65 * Math.abs(Math.sin(i * 0.4));
  }
  audio.controller.setWaveformPeaks({
    mins: samples,
    maxs: samples,
    rms: samples,
  });
}
