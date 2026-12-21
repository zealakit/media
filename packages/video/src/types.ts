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
  readonly worker?: boolean | undefined;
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

export type VideoHdrFormat =
  | "sdr"
  | "hdr10"
  | "hlg"
  | "dolby-vision"
  | "unknown";

export type VideoColorInfo = {
  readonly colorPrimaries: string | null;
  readonly transferCharacteristics: string | null;
  readonly matrixCoefficients: string | null;
  readonly colorRange: "limited" | "full" | "unknown";
  readonly isHdr: boolean;
  readonly hdrFormat: VideoHdrFormat;
};

export type SubtitleTrackInfo = {
  readonly trackId: number;
  readonly codec: string;
  readonly language: string | null;
  readonly title: string | null;
};

export type VideoChapterInfo = {
  readonly index: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly title: string;
};

export type VideoTrackInfo = {
  readonly trackId: number;
  readonly codec: string;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly effectiveFps?: number | undefined;
  readonly isVfr?: boolean | undefined;
  readonly hasBFrames?: boolean | undefined;
  readonly totalFrames?: number | undefined;
  readonly avgGopFrames?: number | undefined;
  readonly rotationDegrees?: 0 | 90 | 180 | 270 | undefined;
  readonly colorInfo?: VideoColorInfo | undefined;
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
  readonly subtitleTracks?: readonly SubtitleTrackInfo[] | undefined;
  readonly chapters?: readonly VideoChapterInfo[] | undefined;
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

export type FrameQualityFilter = {
  readonly skipBlackFrames?: boolean | undefined;
  readonly skipBlurryFrames?: boolean | undefined;
  readonly minLuma?: number | undefined;
  readonly maxLuma?: number | undefined;
  readonly minStdDev?: number | undefined;
  readonly minSharpness?: number | undefined;
  readonly fallbackToBestFrame?: boolean | undefined;
};

export type FrameQualityMetrics = {
  readonly meanLuma: number;
  readonly lumaStdDev: number;
  readonly sharpness: number;
  readonly isBlackFrame: boolean;
  readonly isBlurryFrame: boolean;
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
  readonly qualityFilter?: FrameQualityFilter | undefined;
};

export type ExtractedFrame = {
  readonly index: number;
  readonly timestampMs: number;
  readonly width: number;
  readonly height: number;
  readonly format: VideoFrameFormat;
  readonly data: Uint8Array;
  readonly byteLength: number;
  readonly qualityMetrics?: FrameQualityMetrics | undefined;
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
  readonly compressVideo?:
    | ((
        input: MediaInput,
        plan: VideoCompressionPlan,
        options: CompressVideoOptions,
      ) => Promise<VideoCompressResult>)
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
  readonly mode?: VideoTrimMode | undefined;
  readonly fallbackToKeyframe?: boolean | undefined;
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

export type SubtitleTimingIssueKind =
  | "overlap"
  | "inverted-bounds"
  | "too-short"
  | "out-of-bounds";

export type SubtitleTimingIssue = {
  readonly cueIndex: number;
  readonly kind: SubtitleTimingIssueKind;
  readonly startMs: number;
  readonly endMs: number;
  readonly message: string;
};

export type SubtitleValidationOptions = {
  readonly durationMs?: number | undefined;
  readonly minCueDurationMs?: number | undefined;
  readonly autoResolveOverlaps?: boolean | undefined;
};

export type SubtitleValidationResult = {
  readonly valid: boolean;
  readonly issues: readonly SubtitleTimingIssue[];
  readonly resolvedCues: readonly SubtitleCue[];
};

export type SubtitleBurnInOptions = {
  readonly fontSizePx?: number | undefined;
  readonly position?: "bottom" | "top" | undefined;
  readonly marginPx?: number | undefined;
  readonly textColor?: string | undefined;
  readonly backgroundColor?: string | undefined;
};

export type VideoContactSheetOptions = MediaCallOptions & {
  readonly strategy?: FrameExtractStrategy | undefined;
  readonly count?: number | undefined;
  readonly columns?: number | undefined;
  readonly cellMaxDimension?: number | undefined;
  readonly gapPx?: number | undefined;
  readonly showTimestamps?: boolean | undefined;
  readonly qualityFilter?: FrameQualityFilter | undefined;
  readonly format?: "webp" | "jpeg" | "png" | undefined;
  readonly quality?: number | undefined;
};

export type VideoContactSheetTile = {
  readonly index: number;
  readonly timestampMs: number;
  readonly rectPx: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly qualityMetrics?: FrameQualityMetrics | undefined;
};

export type VideoContactSheetResult = {
  readonly data: Uint8Array;
  readonly format: "webp" | "jpeg" | "png";
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
  readonly byteLength: number;
  readonly tiles: readonly VideoContactSheetTile[];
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

export type VideoCompressionStatus =
  | "compressed"
  | "clamped_no_upscale"
  | "skipped_no_upscale"
  | "kept_original_smaller"
  | "transcode_required";

export type VideoCompressionPreset =
  | "360p"
  | "480p"
  | "720p"
  | "1080p"
  | "web-low"
  | "web-medium"
  | "custom";

export type CompressVideoOptions = MediaCallOptions & {
  readonly preset?: VideoCompressionPreset | undefined;
  readonly maxWidth?: number | undefined;
  readonly maxHeight?: number | undefined;
  readonly targetFps?: number | undefined;
  readonly targetBitrateBps?: number | undefined;
  readonly codec?: "avc" | "hevc" | "vp9" | "av1" | undefined;
  readonly keepAudio?: boolean | undefined;
  readonly skipIfSmallerOrEqual?: boolean | undefined;
};

export type VideoCompressionPlan = {
  readonly sourceMimeType?: string | undefined;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly targetWidth: number;
  readonly targetHeight: number;
  readonly sourceFps?: number | undefined;
  readonly targetFps?: number | undefined;
  readonly sourceBitrateBps?: number | undefined;
  readonly targetBitrateBps: number;
  readonly status: VideoCompressionStatus;
  readonly upscalePrevented: boolean;
  readonly needsTranscode: boolean;
};

export type VideoCompressResult = {
  readonly data: Uint8Array;
  readonly bytes: Uint8Array;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
  readonly originalWidth: number;
  readonly originalHeight: number;
  readonly originalBytes: number;
  readonly outputBytes: number;
  readonly byteLength: number;
  readonly targetFps?: number | undefined;
  readonly targetBitrateBps: number;
  readonly status: VideoCompressionStatus;
  readonly upscalePrevented: boolean;
  readonly transcoded: boolean;
};
