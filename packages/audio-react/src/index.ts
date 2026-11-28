export {
  AudioRoot,
  AudioTrimHandle,
  AudioWaveform,
  useAudioState,
  type AudioRootProps,
  type AudioTrimHandleProps,
  type AudioWaveformProps,
} from "./primitives.js";
export { useAudioContext, type AudioContextValue } from "./context.js";
export {
  MediaError,
  computeWaveformPeaks,
  convertAudio,
  detectSilence,
  probeAudio,
  splitAudioForStt,
  trimSilence,
  type AudioProbeResult,
  type ConvertAudioOptions,
  type ConvertAudioResult,
  type SplitForSttOptions,
  type SplitForSttResult,
} from "@zealakit/media-audio";
