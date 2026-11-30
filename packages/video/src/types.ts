export type MediaDomain = "runtime" | "image" | "video" | "audio" | "ui";
export type MediaInput = Uint8Array | ArrayBuffer | Blob | File;
export type WasmSource = WebAssembly.Module | BufferSource | URL | string;

export type MediaErrorCode =
  | "MD1001_EMPTY_OR_TRUNCATED"
  | "MD1002_UNSUPPORTED_FORMAT"
  | "MD1003_INPUT_TOO_LARGE"
  | "MD1004_WASM_TRAP"
  | "MD1005_ABORTED"
  | "MD1006_INVALID_TOOL_ARGS"
  | "MD1008_CONCURRENCY_LIMIT_EXCEEDED"
  | "MD1009_OPERATION_TIMEOUT"
  | "MD3001_INVALID_CONTAINER"
  | "MD3002_ENCRYPTED_MEDIA"
  | "MD3003_CODEC_UNSUPPORTED"
  | "MD3004_WEBCODECS_UNAVAILABLE"
  | "MD3005_INVALID_TRIM_RANGE"
  | "MD3006_INVALID_SUBTITLE_FORMAT"
  | "MD3007_SUBTITLE_CUES_INVALID"
  | "MD3008_ANIMATION_BUDGET_EXCEEDED"
  | "MD3009_AUDIO_ASSIGN_INVALID"
  | "MD5001_MISSING_CONTEXT"
  | "MD5002_INVALID_AS_CHILD";

export type MediaErrorDetails = Readonly<Record<string, unknown>>;

export class MediaError extends Error {
  readonly code: MediaErrorCode;
  readonly domain: MediaDomain;
  readonly recoverable: boolean;
  readonly details: MediaErrorDetails;

  constructor(
    code: MediaErrorCode,
    domain: MediaDomain,
    message: string,
    recoverable = false,
    details: MediaErrorDetails = {},
  ) {
    super(message);
    this.name = "MediaError";
    this.code = code;
    this.domain = domain;
    this.recoverable = recoverable;
    this.details = Object.freeze({ ...details });
  }
}

export type MediaSafetyLimits = {
  readonly maxInputBytes?: number | undefined;
};

export type BackpressureStrategy = "queue" | "reject";

export type MediaProgressEvent = {
  readonly jobId: number;
  readonly stage: string;
  readonly completedSteps: number;
  readonly totalSteps: number;
  readonly progress: number;
  readonly bytesProcessed?: number | undefined;
  readonly bytesTotal?: number | undefined;
  readonly elapsedMs: number;
};

export type MediaRuntimeConfig = {
  readonly worker?: boolean | "auto" | undefined;
  readonly maxWorkers?: number | undefined;
  readonly idleTimeoutMs?: number | undefined;
  readonly workerUrl?: URL | string | undefined;
  readonly maxConcurrency?: number | undefined;
  readonly maxQueuedJobs?: number | undefined;
  readonly backpressureStrategy?: BackpressureStrategy | undefined;
  readonly maxMemoryBytes?: number | undefined;
  readonly defaultTimeoutMs?: number | undefined;
};

export type MediaCallOptions = {
  readonly signal?: AbortSignal | undefined;
  readonly limits?: MediaSafetyLimits | undefined;
  readonly onProgress?: ((event: MediaProgressEvent) => void) | undefined;
  readonly timeoutMs?: number | undefined;
};

export type MediaBatchOptions = MediaCallOptions & {
  readonly concurrency?: number | undefined;
  readonly failFast?: boolean | undefined;
  readonly backpressureStrategy?: BackpressureStrategy | undefined;
};

export type MediaBatchItemResult<T> =
  | { readonly index: number; readonly ok: true; readonly value: T }
  | { readonly index: number; readonly ok: false; readonly error: MediaError };

export type MediaBatchResult<T> = {
  readonly totalCount: number;
  readonly succeededCount: number;
  readonly failedCount: number;
  readonly elapsedMs: number;
  readonly results: readonly MediaBatchItemResult<T>[];
};

export type VideoContainer = "mp4" | "mov" | "webm" | "mkv";
export type VideoTrimMode = "keyframe" | "accurate";
export type VideoFrameFormat = "webp" | "jpeg" | "png" | "raw-rgba";
export type FrameExtractStrategy =
  | "timestamps"
  | "uniform"
  | "interval"
  | "keyframes"
  | "scene-delta";

export type VideoTrackInfo = {
  readonly trackId: number;
  readonly codec: string;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly bitrateBps: number | null;
  readonly keyframeCount: number;
};

export type AudioTrackInfo = {
  readonly trackId: number;
  readonly codec: string;
  readonly sampleRate: number;
  readonly channels: number;
  readonly bitrateBps: number | null;
  readonly language: string | null;
};

export type VideoProbeResult = {
  readonly container: VideoContainer;
  readonly durationMs: number;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly bitrateBps: number | null;
  readonly isEncrypted: boolean;
  readonly hasVideo: boolean;
  readonly hasAudio: boolean;
  readonly videoTracks: readonly VideoTrackInfo[];
  readonly audioTracks: readonly AudioTrackInfo[];
  readonly keyframeTimestampsMs: readonly number[];
  readonly byteLength: number;
};

export type VideoTrimOptions = MediaCallOptions & {
  readonly startMs: number;
  readonly endMs: number;
  readonly mode?: VideoTrimMode | undefined;
  readonly includeAudio?: boolean | undefined;
  readonly fallbackToKeyframe?: boolean | undefined;
};

export type VideoTrimResult = {
  readonly data: Uint8Array;
  readonly container: VideoContainer;
  readonly modeUsed: VideoTrimMode;
  readonly actualStartMs: number;
  readonly actualEndMs: number;
  readonly durationMs: number;
  readonly byteLength: number;
};

export type ExtractFramesOptions = MediaCallOptions & {
  readonly strategy: FrameExtractStrategy;
  readonly timestampsMs?: readonly number[] | undefined;
  readonly count?: number | undefined;
  readonly intervalMs?: number | undefined;
  readonly sceneDeltaThreshold?: number | undefined;
  readonly maxDimension?: number | undefined;
  readonly format?: VideoFrameFormat | undefined;
  readonly quality?: number | undefined;
};

export type ExtractedFrame = {
  readonly index: number;
  readonly timestampMs: number;
  readonly width: number;
  readonly height: number;
  readonly format: VideoFrameFormat;
  readonly data: Uint8Array;
  readonly byteLength: number;
};

export type FilmstripOptions = ExtractFramesOptions & {
  readonly onFrame?: ((frame: ExtractedFrame) => void) | undefined;
};

export type DemuxAudioOptions = MediaCallOptions & {
  readonly trackIndex?: number | undefined;
};

export type DemuxAudioResult = {
  readonly data: Uint8Array;
  readonly container: string;
  readonly codec: string;
  readonly durationMs: number;
  readonly sampleRate: number;
  readonly channels: number;
  readonly byteLength: number;
};

export type VideoCapabilities = {
  readonly webCodecsDecode: boolean;
  readonly webCodecsEncode: boolean;
  readonly keyframeTrimSupported: true;
  readonly accurateTrimSupported: boolean;
  readonly hasCustomCodecAdapter: boolean;
};

export type VideoCodecAdapter = {
  readonly decodeFrames: (
    input: MediaInput,
    probe: VideoProbeResult,
    options: ExtractFramesOptions,
  ) => Promise<readonly ExtractedFrame[]>;
  readonly transcodeRange?:
    | ((
        input: MediaInput,
        probe: VideoProbeResult,
        options: VideoTrimOptions,
      ) => Promise<VideoTrimResult>)
    | undefined;
  readonly encodeAudioToM4a?:
    | ((
        audioBytes: Uint8Array,
        options?: MediaCallOptions,
      ) => Promise<Uint8Array>)
    | undefined;
};

export type AssignAudioMode = "replace" | "add";
export type AssignAudioFit =
  | "trim-audio"
  | "loop-audio"
  | "shortest"
  | "keep-all";

export type AssignAudioOptions = MediaCallOptions & {
  readonly mode?: AssignAudioMode | undefined;
  readonly fit?: AssignAudioFit | undefined;
  readonly audioStartMs?: number | undefined;
  readonly audioOffsetMs?: number | undefined;
  readonly audioTrackIndex?: number | undefined;
  readonly language?: string | undefined;
};

export type AssignAudioResult = {
  readonly data: Uint8Array;
  readonly container: VideoContainer;
  readonly durationMs: number;
  readonly videoDurationMs: number;
  readonly audioDurationMs: number;
  readonly audioCodec: string;
  readonly sampleRate: number;
  readonly channels: number;
  readonly audioTrackCount: number;
  readonly byteLength: number;
};

export type VideoTimeSegment = {
  readonly startMs: number;
  readonly endMs: number;
};

export type SpliceVideoOptions = MediaCallOptions & {
  readonly keepSegments?: readonly VideoTimeSegment[] | undefined;
  readonly removeSegments?: readonly VideoTimeSegment[] | undefined;
  readonly includeAudio?: boolean | undefined;
};

export type SpliceVideoResult = {
  readonly data: Uint8Array;
  readonly keptSegments: readonly VideoTimeSegment[];
  readonly durationMs: number;
  readonly byteLength: number;
};

export type SubtitleFormat = "srt" | "vtt";

export type SubtitleCue = {
  readonly id?: string | undefined;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly voice?: string | undefined;
};

export type ExportAnimationOptions = MediaCallOptions & {
  readonly format?: "webp" | "gif" | undefined;
  readonly fps?: number | undefined;
  readonly delayMs?: number | undefined;
  readonly maxBytes?: number | undefined;
};

export type ExportAnimationResult = {
  readonly data: Uint8Array;
  readonly format: "webp" | "gif";
  readonly mimeType: "image/webp" | "image/gif";
  readonly width: number;
  readonly height: number;
  readonly frameCount: number;
  readonly byteLength: number;
};
