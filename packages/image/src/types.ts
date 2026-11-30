export type MediaInput = Uint8Array | ArrayBuffer | Blob;
export type WasmSource = WebAssembly.Module | BufferSource | URL | string;

export type MediaSafetyLimits = {
  readonly maxInputBytes?: number | undefined;
  readonly maxPixels?: number | undefined;
  readonly maxDimension?: number | undefined;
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
  readonly worker?: boolean | "auto" | undefined;
  readonly transferInput?: boolean | undefined;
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

export type MediaDomain = "runtime" | "image" | "video" | "audio" | "ui";

export type MediaErrorCode =
  | "MD1001_EMPTY_OR_TRUNCATED"
  | "MD1002_UNSUPPORTED_FORMAT"
  | "MD1003_INPUT_TOO_LARGE"
  | "MD1004_WASM_TRAP"
  | "MD1005_ABORTED"
  | "MD1006_INVALID_TOOL_ARGS"
  | "MD1007_WASM_INIT_FAILED"
  | "MD1008_CONCURRENCY_LIMIT_EXCEEDED"
  | "MD1009_OPERATION_TIMEOUT"
  | "MD2001_DIMENSIONS_EXCEEDED"
  | "MD2002_VECTOR_SVG_NOT_ALLOWED"
  | "MD2003_HEIC_UNSUPPORTED"
  | "MD2004_CORRUPT_IMAGE"
  | "MD2005_INVALID_CROP_RECT"
  | "MD2006_TARGET_SIZE_UNREACHABLE"
  | "MD2007_INVALID_GRID_SPEC"
  | "MD2008_SVG_RASTERIZE_UNSAFE"
  | "MD2009_INVALID_MASK_POLYGON"
  | "MD3001_INVALID_CONTAINER"
  | "MD3002_ENCRYPTED_MEDIA"
  | "MD3003_CODEC_UNSUPPORTED"
  | "MD3004_WEBCODECS_UNAVAILABLE"
  | "MD3005_INVALID_TRIM_RANGE"
  | "MD3006_INVALID_SUBTITLE_FORMAT"
  | "MD3007_SUBTITLE_CUES_INVALID"
  | "MD3008_ANIMATION_BUDGET_EXCEEDED"
  | "MD4001_INVALID_AUDIO"
  | "MD4002_UNSUPPORTED_SAMPLE_RATE"
  | "MD4003_ENCODER_UNAVAILABLE"
  | "MD4004_CHUNK_LIMIT_IMPOSSIBLE"
  | "MD4005_INVALID_LOUDNESS_TARGET"
  | "MD5001_MISSING_CONTEXT"
  | "MD5002_INVALID_AS_CHILD";

export type MediaErrorDetails = Readonly<
  Record<string, string | number | boolean | null>
>;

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

export type ImageFormat = "webp" | "jpeg" | "png" | "avif";
export type ImageColorSpace = "srgb" | "cmyk" | "grayscale" | "unknown";
export type ExifOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type ImageProbeResult = {
  readonly format: ImageFormat;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly orientation: ExifOrientation;
  readonly hasAlpha: boolean;
  readonly colorSpace: ImageColorSpace;
  readonly hasExif: boolean;
  readonly hasGps: boolean;
  readonly hasIcc: boolean;
  readonly byteLength: number;
};

export type CropRect = {
  readonly unit?: "px" | "normalized" | undefined;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type ResizeFit = "cover" | "contain" | "inside" | "exact";
export type ResizeFilter = "lanczos3" | "catmullRom" | "bilinear";

export type ResizeOptions = {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly fit?: ResizeFit | undefined;
  readonly filter?: ResizeFilter | undefined;
  readonly withoutEnlargement?: boolean | undefined;
};

export type WatermarkAnchor =
  | "top-left"
  | "top-center"
  | "top-right"
  | "center-left"
  | "center"
  | "center-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type WatermarkOptions = {
  readonly overlay: MediaInput;
  readonly anchor?: WatermarkAnchor | undefined;
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly unit?: "px" | "normalized" | undefined;
  readonly scale?: number | undefined;
  readonly opacity?: number | undefined;
  readonly marginPx?: number | undefined;
};

export type MetadataPolicy = {
  readonly stripAll?: boolean | undefined;
  readonly preserveIcc?: boolean | undefined;
};

export type ImageAdjustments = {
  readonly brightness?: number | undefined;
  readonly contrast?: number | undefined;
  readonly saturation?: number | undefined;
  readonly sharpen?: number | undefined;
  readonly grayscale?: boolean | undefined;
};

export type ImageRedactionMode = "blur" | "pixelate" | "solid";

export type ImageRedactionRegion = {
  readonly unit?: "px" | "ratio" | undefined;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly mode?: ImageRedactionMode | undefined;
  readonly radiusPx?: number | undefined;
  readonly blockSizePx?: number | undefined;
  readonly colorRgba?: readonly [number, number, number, number] | undefined;
};

export type RedactImageOptions = MediaCallOptions & {
  readonly format?: ImageFormat | undefined;
  readonly quality?: number | undefined;
  readonly autoOrient?: boolean | undefined;
};

export type RedactImageResult = ImageTransformResult & {
  readonly metadataStripped: true;
  readonly redactedCount: number;
};

export type CompositeGridOptions = MediaCallOptions & {
  readonly columns?: number | undefined;
  readonly gapPx?: number | undefined;
  readonly tileWidthPx?: number | undefined;
  readonly tileHeightPx?: number | undefined;
  readonly background?: readonly [number, number, number, number] | undefined;
  readonly format?: ImageFormat | undefined;
  readonly quality?: number | undefined;
};

export type GridTilePlacement = {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type CompositeGridResult = {
  readonly data: Uint8Array;
  readonly format: ImageFormat;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
  readonly byteLength: number;
  readonly tileCount: number;
  readonly tiles: readonly GridTilePlacement[];
};

export type ImagePipelineOptions = MediaCallOptions & {
  readonly steps: readonly (
    | { readonly op: "orient" }
    | { readonly op: "crop"; readonly rect: CropRect }
    | { readonly op: "resize"; readonly options: ResizeOptions }
    | { readonly op: "adjust"; readonly adjustments: ImageAdjustments }
    | {
        readonly op: "redact";
        readonly regions: readonly ImageRedactionRegion[];
      }
    | { readonly op: "watermark"; readonly watermark: WatermarkOptions }
    | { readonly op: "metadata"; readonly policy: MetadataPolicy }
    | {
        readonly op: "encode";
        readonly format: ImageFormat;
        readonly quality?: number | undefined;
      }
    | {
        readonly op: "optimizeForAi";
        readonly options?: OptimizeForAiOptions | undefined;
      }
  )[];
};

export type ImageTransformOptions = MediaCallOptions & {
  readonly autoOrient?: boolean | undefined;
  readonly crop?: CropRect | undefined;
  readonly resize?: ResizeOptions | undefined;
  readonly rotate?: number | undefined;
  readonly flipHorizontal?: boolean | undefined;
  readonly flipVertical?: boolean | undefined;
  readonly background?: readonly [number, number, number, number] | undefined;
  readonly watermark?: WatermarkOptions | undefined;
  readonly adjustments?: ImageAdjustments | undefined;
  readonly redactions?: readonly ImageRedactionRegion[] | undefined;
  readonly format?: ImageFormat | undefined;
  readonly quality?: number | undefined;
  readonly lossless?: boolean | undefined;
  readonly metadata?: MetadataPolicy | undefined;
  readonly allowBrowserDecodeFallback?: boolean | undefined;
};

export type ImageTransformResult = {
  readonly data: Uint8Array;
  readonly format: ImageFormat;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
  readonly byteLength: number;
  readonly originalByteLength: number;
  readonly savingsRatio: number;
};

export type RawRgbaResult = {
  readonly rgba: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
};

export type VisionAiPreset =
  | "vision-low"
  | "vision-high"
  | "ocr-document"
  | "custom";

export type OptimizeForAiOptions = MediaCallOptions & {
  readonly preset?: VisionAiPreset | undefined;
  readonly maxLongEdge?: number | undefined;
  readonly maxPixels?: number | undefined;
  readonly maxBytes?: number | undefined;
  readonly alignMultiple?: number | undefined;
  readonly preferredFormats?: readonly ("webp" | "jpeg" | "png")[] | undefined;
  readonly minQuality?: number | undefined;
};

export type OptimizeForAiResult = ImageTransformResult & {
  readonly metadataStripped: true;
  readonly scaleApplied: number;
  readonly qualityUsed: number;
};
