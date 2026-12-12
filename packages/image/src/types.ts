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

export type MetadataRetainField =
  | "icc"
  | "copyright"
  | "artist"
  | "description"
  | "orientation";

export type MetadataPolicy = {
  readonly stripAll?: boolean | undefined;
  readonly preserveIcc?: boolean | undefined;
  readonly stripSensitive?: boolean | undefined;
  readonly retainFields?: readonly MetadataRetainField[] | undefined;
};

export type ImageMetadataReport = {
  readonly metadataStripped: boolean;
  readonly gpsStripped: boolean;
  readonly deviceTagsStripped: boolean;
  readonly ifd1ThumbnailStripped: boolean;
  readonly retainedFields: readonly MetadataRetainField[];
  readonly strippedFields: readonly string[];
};

export type ImageOperationVerification = {
  readonly outputWidth: number;
  readonly outputHeight: number;
  readonly inputByteLength: number;
  readonly outputByteLength: number;
  readonly compressionRatio: number;
  readonly metadataStripped: boolean;
  readonly gpsStripped: boolean;
  readonly retainedMetadataFields: readonly MetadataRetainField[];
  readonly redactedRegionCount: number;
  readonly redactionVerified: boolean;
  readonly outputFormat: ImageFormat;
};

export type ImagePolygonPoint = {
  readonly x: number;
  readonly y: number;
};

export type ImageRedactionMask =
  | {
      readonly shape: "rect";
      readonly unit?: "px" | "normalized" | "ratio" | undefined;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly shape: "ellipse";
      readonly unit?: "px" | "normalized" | "ratio" | undefined;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly shape: "polygon";
      readonly unit?: "px" | "normalized" | "ratio" | undefined;
      readonly points: readonly ImagePolygonPoint[];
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
  readonly unit?: "px" | "ratio" | "normalized" | undefined;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly mask?: ImageRedactionMask | undefined;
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
  readonly metadataReport?: ImageMetadataReport | undefined;
  readonly verification?: ImageOperationVerification | undefined;
};

export type PaletteColor = {
  readonly hex: string;
  readonly rgb: readonly [number, number, number];
  readonly ratio: number;
};

export type ImagePlaceholder = {
  readonly kind: "thumbhash" | "lqip";
  readonly thumbhashBase64?: string | undefined;
  readonly data?: Uint8Array | undefined;
  readonly mimeType?: "image/webp" | undefined;
  readonly width: number;
  readonly height: number;
};

export type ImageFingerprints = {
  readonly dhash64: string;
  readonly phash64: string;
};

export type ImageAnalysisOptions = MediaCallOptions & {
  readonly paletteMaxColors?: number | undefined;
  readonly placeholderKind?: "thumbhash" | "lqip" | "both" | undefined;
  readonly fingerprints?: boolean | undefined;
};

export type ImageAnalysisResult = {
  readonly width: number;
  readonly height: number;
  readonly aspectRatio: number;
  readonly palette: readonly PaletteColor[];
  readonly placeholder: ImagePlaceholder;
  readonly fingerprints: ImageFingerprints;
};

export type FingerprintComparison = {
  readonly dhashDistance: number;
  readonly phashDistance: number;
  readonly similarity: number;
};

export type SvgRasterizeOptions = MediaCallOptions & {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly scale?: number | undefined;
  readonly background?: readonly [number, number, number, number] | undefined;
  readonly format?: "webp" | "png" | "jpeg" | "raw-rgba" | undefined;
  readonly quality?: number | undefined;
};

export type ImageCodecAdapter = {
  readonly formats: readonly string[];
  readonly decode?:
    | ((bytes: Uint8Array, format: string) => Promise<RawRgbaResult>)
    | undefined;
  readonly encode?:
    | ((
        rgba: Uint8ClampedArray,
        width: number,
        height: number,
        format: string,
        quality?: number,
      ) => Promise<Uint8Array>)
    | undefined;
};

export type ImageCapabilities = {
  readonly formats: readonly ImageFormat[];
  readonly svgSidecarAvailable: boolean;
  readonly hasCustomCodecAdapter: boolean;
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

export type MediaCompressionStatus =
  | "compressed"
  | "clamped_no_upscale"
  | "skipped_no_upscale"
  | "kept_original_smaller";

export type ImageCompressionPreset =
  | "web-low"
  | "web-medium"
  | "web-high"
  | "thumbnail"
  | "archive"
  | "custom";

export type CompressImageOptions = MediaCallOptions & {
  readonly preset?: ImageCompressionPreset | undefined;
  readonly maxWidth?: number | undefined;
  readonly maxHeight?: number | undefined;
  readonly quality?: number | undefined;
  readonly format?: ImageFormat | undefined;
  readonly maxBytes?: number | undefined;
  readonly keepOriginalIfSmaller?: boolean | undefined;
  readonly stripMetadata?: boolean | undefined;
};

export type ImageCompressResult = {
  readonly data: Uint8Array;
  readonly bytes: Uint8Array;
  readonly format: ImageFormat;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
  readonly originalWidth: number;
  readonly originalHeight: number;
  readonly originalBytes: number;
  readonly outputBytes: number;
  readonly byteLength: number;
  readonly compressionRatio: number;
  readonly metadataStripped: boolean;
  readonly status: MediaCompressionStatus;
  readonly upscalePrevented: boolean;
};
