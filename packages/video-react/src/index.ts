export {
  VideoRoot,
  VideoTrimHandle,
  VideoTrimmer,
  useVideoState,
  type VideoRootProps,
  type VideoTrimHandleProps,
  type VideoTrimmerProps,
} from "./primitives.js";
export { useVideoContext, type VideoContextValue } from "./context.js";
export {
  MediaError,
  probeVideo,
  trimVideo,
  type VideoProbeResult,
  type VideoTrimOptions,
  type VideoTrimResult,
} from "@zealakit/media-video";
