export type JsonSchema = Readonly<Record<string, unknown>>;

export type MediaToolDefinition = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
};

export const VIDEO_TOOL_DEFINITIONS: readonly MediaToolDefinition[] = [
  {
    name: "media_video_inspect",
    description:
      "Inspect video container, duration, resolution, fps, tracks, and keyframe timestamps.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
      },
    },
  },
  {
    name: "media_video_trim",
    description:
      "Trim a video between startMs and endMs using keyframe or accurate mode.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef", "startMs", "endMs"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        startMs: { type: "number", minimum: 0 },
        endMs: { type: "number", exclusiveMinimum: 0 },
        mode: { type: "string", enum: ["keyframe", "accurate"] },
        includeAudio: { type: "boolean" },
      },
    },
  },
  {
    name: "media_video_extract_frames",
    description:
      "Extract representative frames from a video by timestamps, keyframes, or scene delta.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef", "strategy"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        strategy: {
          type: "string",
          enum: [
            "timestamps",
            "uniform",
            "interval",
            "keyframes",
            "scene-delta",
          ],
        },
        timestampsMs: { type: "array", items: { type: "number", minimum: 0 } },
        count: { type: "integer", minimum: 1, maximum: 32 },
        intervalMs: { type: "number", minimum: 100 },
        sceneDeltaThreshold: { type: "number", minimum: 0, maximum: 1 },
        maxDimension: { type: "integer", minimum: 64, maximum: 2048 },
        format: { type: "string", enum: ["webp", "jpeg", "png", "raw-rgba"] },
      },
    },
  },
  {
    name: "media_video_demux_audio",
    description:
      "Demux an audio track from a video container into a standalone audio file.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        trackIndex: { type: "integer", minimum: 0, maximum: 15 },
      },
    },
  },
  {
    name: "media_video_splice",
    description:
      "Multi-cut splice an MP4/MOV video by keepSegments or removeSegments with keyframe alignment.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        keepSegments: { type: "array" },
        removeSegments: { type: "array" },
        includeAudio: { type: "boolean" },
      },
    },
  },
  {
    name: "media_video_export_animation",
    description:
      "Export a short video clip into a lightweight animated WebP or GIF89a preview under a byte budget.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        format: { type: "string", enum: ["webp", "gif"] },
        fps: { type: "number", minimum: 1, maximum: 60 },
        maxBytes: { type: "integer", minimum: 1024 },
      },
    },
  },
  {
    name: "media_video_assign_audio",
    description:
      "Replace or append an audio track onto an MP4/MOV video with duration fit alignment.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["videoFileRef", "audioFileRef"],
      properties: {
        videoFileRef: { type: "string", minLength: 1 },
        audioFileRef: { type: "string", minLength: 1 },
        mode: { type: "string", enum: ["replace", "add"] },
        fit: {
          type: "string",
          enum: ["trim-audio", "loop-audio", "shortest", "keep-all"],
        },
        audioStartMs: { type: "number", minimum: 0 },
        audioOffsetMs: { type: "number", minimum: 0 },
        audioTrackIndex: { type: "integer", minimum: 0, maximum: 15 },
        language: { type: "string", minLength: 3, maxLength: 3 },
      },
    },
  },
  {
    name: "media_video_subtitles",
    description:
      "Parse, validate overlapping/out-of-bounds cues, remap across kept segments, and format SRT/VTT subtitles.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["text"],
      properties: {
        text: { type: "string", minLength: 1 },
        outputFormat: { type: "string", enum: ["srt", "vtt"] },
        durationMs: { type: "number", minimum: 0 },
        minCueDurationMs: { type: "number", minimum: 0 },
        autoResolveOverlaps: { type: "boolean" },
      },
    },
  },
  {
    name: "media_video_contact_sheet",
    description:
      "Build a timestamped WebP contact sheet grid from representative video frames.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        count: { type: "integer", minimum: 1, maximum: 36 },
        columns: { type: "integer", minimum: 1, maximum: 16 },
        cellMaxDimension: { type: "integer", minimum: 32, maximum: 1024 },
        showTimestamps: { type: "boolean" },
      },
    },
  },
  {
    name: "media_video_compress",
    description:
      "Downscale-only video compression planner and transcoder (e.g. 720p to 480p/360p) that never upscales.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        preset: {
          enum: [
            "360p",
            "480p",
            "720p",
            "1080p",
            "web-low",
            "web-medium",
            "custom",
          ],
        },
        maxWidth: { type: "integer", minimum: 2, maximum: 8192 },
        maxHeight: { type: "integer", minimum: 2, maximum: 8192 },
        targetFps: { type: "number", minimum: 1, maximum: 120 },
        targetBitrateBps: { type: "integer", minimum: 64000 },
        skipIfSmallerOrEqual: { type: "boolean" },
      },
    },
  },
];
