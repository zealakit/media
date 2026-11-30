import { readFile } from "node:fs/promises";
import path from "node:path";
import { probeAudio } from "@zealakit/media-audio";
import { AUDIO_TOOL_DEFINITIONS } from "@zealakit/media-audio/tools";
import {
  compositeImageGrid,
  optimizeImageForAi,
  probeImage,
  redactImageRegions,
} from "@zealakit/media-image";
import { MEDIA_IMAGE_TOOL_DEFINITIONS } from "@zealakit/media-image/tools";
import {
  demuxAudioTrack,
  exportVideoAnimation,
  probeVideo,
  trimVideo,
  type ExtractedFrame,
} from "@zealakit/media-video";
import {
  createMediaToolExecutor,
  VIDEO_TOOL_DEFINITIONS,
} from "@zealakit/media-video/tools";

function buildSampleFrame(
  index: number,
  width: number,
  height: number,
): ExtractedFrame {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      data[idx] = (x * 2 + index * 40) & 255;
      data[idx + 1] = (y * 2 + index * 25) & 255;
      data[idx + 2] = 180;
      data[idx + 3] = 255;
    }
  }
  return {
    index,
    timestampMs: index * 250,
    width,
    height,
    format: "raw-rgba",
    data,
    byteLength: data.byteLength,
  };
}

const sampleDir = path.resolve(import.meta.dirname, "../../../../_sample");
const videoBytes = new Uint8Array(
  await readFile(path.join(sampleDir, "sample_video.mp4")),
);
const audioBytes = new Uint8Array(
  await readFile(path.join(sampleDir, "sample_audio.mp4")),
);

const videoProbe = await probeVideo(videoBytes);
const trimmed = await trimVideo(videoBytes, { startMs: 0, endMs: 5000 });
const demuxed = await demuxAudioTrack(videoBytes, { trackIndex: 0 });
const audioProbe = await probeAudio(audioBytes);

const artifactStore = new Map<string, Uint8Array>([
  ["vid_sample", videoBytes],
  ["aud_sample", audioBytes],
]);
const executeVideoTool = createMediaToolExecutor({
  getBytes: async (ref) => {
    const bytes = artifactStore.get(ref);
    if (!bytes) throw new Error(`Missing artifact ${ref}`);
    return bytes;
  },
  putBytes: async (bytes) => {
    const ref = `out_${artifactStore.size}`;
    artifactStore.set(ref, bytes);
    return ref;
  },
});
const assignedToolRes = await executeVideoTool("media_video_assign_audio", {
  videoFileRef: "vid_sample",
  audioFileRef: "aud_sample",
  mode: "replace",
  fit: "trim-audio",
  language: "eng",
});

const frames = [0, 1, 2].map((i) => buildSampleFrame(i, 120, 80));
const animWebp = await exportVideoAnimation(frames, {
  fps: 4,
  format: "webp",
});
const animProbe = await probeImage(animWebp.data);
const aiOpt = await optimizeImageForAi(animWebp.data, {
  maxLongEdge: 120,
  preset: "vision-high",
});
const redacted = await redactImageRegions(animWebp.data, [
  { x: 0.1, y: 0.1, width: 0.4, height: 0.4, unit: "ratio", mode: "pixelate" },
]);
const grid = await compositeImageGrid([animWebp.data, redacted.data], {
  columns: 2,
  tileWidthPx: 120,
  tileHeightPx: 80,
  format: "webp",
});

const tools = [
  ...MEDIA_IMAGE_TOOL_DEFINITIONS,
  ...VIDEO_TOOL_DEFINITIONS,
  ...AUDIO_TOOL_DEFINITIONS,
].map((t) => t.name);

console.log(
  JSON.stringify(
    {
      tools,
      sampleVideo: {
        container: videoProbe.container,
        resolution: `${videoProbe.width}x${videoProbe.height}`,
        fps: videoProbe.fps,
        durationMs: videoProbe.durationMs,
        keyframes: videoProbe.keyframeTimestampsMs.length,
        trimmedBytes: trimmed.byteLength,
        demuxedAudioBytes: demuxed.byteLength,
        assignedAudioTool: assignedToolRes,
      },
      sampleAudio: audioProbe,
      imageAndAnim: {
        animWebpBytes: animWebp.byteLength,
        animProbeFormat: animProbe.format,
        aiQualityUsed: aiOpt.qualityUsed,
        aiOptimizedBytes: aiOpt.byteLength,
        redactedBytes: redacted.byteLength,
        gridBytes: grid.byteLength,
      },
    },
    null,
    2,
  ),
);
