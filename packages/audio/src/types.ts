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
  | "MD4001_INVALID_AUDIO"
  | "MD4002_UNSUPPORTED_SAMPLE_RATE"
  | "MD4003_ENCODER_UNAVAILABLE"
  | "MD4004_CHUNK_LIMIT_IMPOSSIBLE"
  | "MD4005_INVALID_LOUDNESS_TARGET"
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

export type AudioInputFormat =
  | "wav"
  | "mp3"
  | "ogg"
  | "flac"
  | "m4a"
  | "mp4"
  | "webm";
export type AudioOutputFormat = "wav" | "ogg" | "mp3";

export type AudioProbeResult = {
  readonly format: AudioInputFormat;
  readonly codec: "pcm" | "mp3" | "opus" | "vorbis" | "flac" | "aac";
  readonly durationMs: number;
  readonly sampleRate: number;
  readonly channels: number;
  readonly bitDepth: number | null;
  readonly bitrateBps: number | null;
  readonly byteLength: number;
};

export type ConvertAudioOptions = MediaCallOptions & {
  readonly format: AudioOutputFormat;
  readonly sampleRate?: number | undefined;
  readonly channels?: 1 | 2 | undefined;
  readonly bitrateKbps?: number | undefined;
  readonly startMs?: number | undefined;
  readonly endMs?: number | undefined;
};

export type ConvertAudioResult = {
  readonly data: Uint8Array;
  readonly format: AudioOutputFormat;
  readonly durationMs: number;
  readonly sampleRate: number;
  readonly channels: number;
  readonly byteLength: number;
};

export type TimeSegment = {
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
};

export type SilenceDetectOptions = MediaCallOptions & {
  readonly thresholdDb?: number | undefined;
  readonly minSilenceDurationMs?: number | undefined;
  readonly paddingMs?: number | undefined;
  readonly windowMs?: number | undefined;
  readonly hopMs?: number | undefined;
};

export type SilenceDetectResult = {
  readonly durationMs: number;
  readonly speechSegments: readonly TimeSegment[];
  readonly silenceSegments: readonly TimeSegment[];
  readonly totalSpeechMs: number;
  readonly totalSilenceMs: number;
};

export type TrimSilenceOptions = SilenceDetectOptions & {
  readonly mode?: "edges" | "all" | undefined;
  readonly maxInternalSilenceMs?: number | undefined;
  readonly fadeMs?: number | undefined;
  readonly format?: AudioOutputFormat | undefined;
  readonly sampleRate?: number | undefined;
  readonly channels?: 1 | 2 | undefined;
};

export type SplitForSttOptions = SilenceDetectOptions & {
  readonly format?: AudioOutputFormat | undefined;
  readonly sampleRate?: number | undefined;
  readonly channels?: 1 | 2 | undefined;
  readonly maxChunkDurationMs?: number | undefined;
  readonly maxChunkBytes?: number | undefined;
  readonly lookbackWindowMs?: number | undefined;
  readonly fadeMs?: number | undefined;
};

export type AudioSttChunk = {
  readonly index: number;
  readonly data: Uint8Array;
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  readonly byteLength: number;
};

export type SplitForSttResult = {
  readonly format: AudioOutputFormat;
  readonly sampleRate: number;
  readonly channels: number;
  readonly totalDurationMs: number;
  readonly chunks: readonly AudioSttChunk[];
};

export type WaveformPeaksOptions = MediaCallOptions & {
  readonly buckets?: number | undefined;
};

export type WaveformPeaksResult = {
  readonly durationMs: number;
  readonly buckets: number;
  readonly mins: Float32Array;
  readonly maxs: Float32Array;
  readonly rms: Float32Array;
};

export type AudioEncoderAdapter = {
  readonly format: AudioOutputFormat;
  readonly encodePcm: (
    pcmInterleavedF32: Float32Array,
    sampleRate: number,
    channels: number,
    bitrateKbps?: number,
  ) => Promise<Uint8Array>;
};

export type AudioContainerDecoder = (
  bytes: Uint8Array,
) => Promise<Uint8Array | null> | Uint8Array | null;

export type AudioLoudnessMeasurement = {
  readonly integratedLufs: number;
  readonly truePeakDbtp: number;
  readonly loudnessRangeLu: number;
  readonly durationMs: number;
};

export type NormalizeAudioOptions = MediaCallOptions & {
  readonly targetLufs?: number | undefined;
  readonly truePeakLimitDb?: number | undefined;
  readonly highPassHz?: number | undefined;
  readonly lowPassHz?: number | undefined;
  readonly noiseGateDb?: number | undefined;
  readonly format?: AudioOutputFormat | undefined;
};

export type NormalizeAudioResult = {
  readonly data: Uint8Array;
  readonly format: AudioOutputFormat;
  readonly measurement: AudioLoudnessMeasurement;
  readonly byteLength: number;
};

export type SpeakerHint = {
  readonly speakerId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly confidence: number;
  readonly pitchHz: number;
};

export type DetectSpeakerHintsOptions = MediaCallOptions & {
  readonly minTurnMs?: number | undefined;
  readonly sensitivity?: number | undefined;
};

export type AudioCleanFilterOptions = {
  readonly highPassHz?: number | undefined;
  readonly lowPassHz?: number | undefined;
  readonly humNotchHz?: 50 | 60 | undefined;
  readonly noiseGateDb?: number | undefined;
};

export type AudioCodecAdapter = {
  readonly formats: readonly string[];
  readonly decode?:
    | ((
        bytes: Uint8Array,
        format: string,
        options?: MediaCallOptions,
      ) => Promise<{
        readonly pcmInterleavedF32: Float32Array;
        readonly sampleRate: number;
        readonly channels: number;
      }>)
    | undefined;
  readonly encode?:
    | ((
        pcmInterleavedF32: Float32Array,
        sampleRate: number,
        channels: number,
        format: string,
        bitrateKbps?: number,
      ) => Promise<Uint8Array>)
    | undefined;
};

export type AudioCapabilities = {
  readonly nativeDecodeFormats: readonly AudioInputFormat[];
  readonly nativeEncodeFormats: readonly AudioOutputFormat[];
  readonly webAudioDecode: boolean;
  readonly customAdapterFormats: readonly string[];
};

export type SpeechCompressorOptions = {
  readonly thresholdDb?: number | undefined;
  readonly ratio?: number | undefined;
  readonly attackMs?: number | undefined;
  readonly releaseMs?: number | undefined;
};

export type SpeechEnhanceOptions = MediaCallOptions & {
  readonly targetLufs?: number | undefined;
  readonly maxSegmentGainDb?: number | undefined;
  readonly maxTruePeakDbtp?: number | undefined;
  readonly filter?: AudioCleanFilterOptions | undefined;
  readonly compressor?: SpeechCompressorOptions | undefined;
  readonly crossfadeMs?: number | undefined;
  readonly format?: AudioOutputFormat | undefined;
  readonly sampleRate?: number | undefined;
  readonly channels?: 1 | 2 | undefined;
};

export type SpeechEnhanceResult = NormalizeAudioResult & {
  readonly leveledSegmentCount: number;
  readonly noiseFloorDb: number;
};

export type AudioSegmentKind = "speech" | "silence" | "music-or-noise";

export type TaggedAudioSegment = {
  readonly index: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  readonly kind: AudioSegmentKind;
  readonly integratedLufs: number;
  readonly peakDbfs: number;
  readonly snrEstimateDb: number;
  readonly speakerClusterHint: string | null;
  readonly medianPitchHz: number | null;
  readonly speakerChangeConfidence: number;
};

export type AnalyzeAudioSegmentsOptions = SilenceDetectOptions &
  DetectSpeakerHintsOptions;

export type AnalyzeAudioSegmentsResult = {
  readonly durationMs: number;
  readonly segments: readonly TaggedAudioSegment[];
  readonly totalSpeechMs: number;
  readonly totalSilenceMs: number;
};

export type AudioCompressionStatus =
  | "compressed"
  | "clamped_no_upscale"
  | "skipped_no_upscale"
  | "kept_original_smaller";

export type AudioCompressionPreset =
  | "voice-low"
  | "voice-standard"
  | "music-medium"
  | "archive"
  | "custom";

export type CompressAudioOptions = MediaCallOptions & {
  readonly preset?: AudioCompressionPreset | undefined;
  readonly format?: "wav" | "ogg" | "mp3" | "opus" | undefined;
  readonly targetSampleRate?: number | undefined;
  readonly targetChannels?: 1 | 2 | undefined;
  readonly bitDepth?: 8 | 16 | undefined;
  readonly targetBitrateKbps?: number | undefined;
  readonly keepOriginalIfSmaller?: boolean | undefined;
};

export type AudioCompressResult = {
  readonly data: Uint8Array;
  readonly bytes: Uint8Array;
  readonly mimeType: string;
  readonly sampleRate: number;
  readonly channels: number;
  readonly originalSampleRate: number;
  readonly originalChannels: number;
  readonly originalBytes: number;
  readonly outputBytes: number;
  readonly byteLength: number;
  readonly status: AudioCompressionStatus;
  readonly upscalePrevented: boolean;
};
