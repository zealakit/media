import {
  analyzeImage,
  compositeImageGrid,
  compressImage,
  optimizeImageForAi,
  probeImage,
  rasterizeVector,
  redactImageRegions,
  transformImage,
} from "../api.js";
import { MediaError } from "../types.js";
import type {
  CropRect,
  ImageAdjustments,
  ImageCompressionPreset,
  ImageFormat,
  ImageRedactionRegion,
  MediaSafetyLimits,
  ResizeFit,
  VisionAiPreset,
} from "../types.js";
import { MEDIA_IMAGE_TOOL_DEFINITIONS } from "./schemas.js";
import type { JsonSchema, MediaToolDefinition } from "./schemas.js";

export type { JsonSchema, MediaToolDefinition };
export { MEDIA_IMAGE_TOOL_DEFINITIONS };

export type MediaFileMeta = {
  readonly mimeType: string;
  readonly byteLength: number;
  readonly fileName?: string | undefined;
};

export type MediaToolHost = {
  readonly getBytes: (ref: string) => Promise<Uint8Array>;
  readonly putBytes: (
    bytes: Uint8Array,
    meta: MediaFileMeta,
  ) => Promise<string>;
};

export type MediaToolPolicy = {
  readonly maxInputBytes?: number | undefined;
  readonly maxOutputBytes?: number | undefined;
  readonly maxInlineBase64Bytes?: number | undefined;
  readonly limits?: MediaSafetyLimits | undefined;
};

export type MediaToolResult =
  | { readonly ok: true; readonly data: Readonly<Record<string, unknown>> }
  | {
      readonly ok: false;
      readonly error: {
        readonly code: string;
        readonly message: string;
        readonly recoverable: boolean;
      };
    };

export type MediaToolExecutor = {
  readonly tools: readonly MediaToolDefinition[];
  readonly execute: (
    name: string,
    rawArgs: unknown,
    options?: { readonly signal?: AbortSignal | undefined },
  ) => Promise<MediaToolResult>;
};

const DEFAULT_MAX_INPUT = 104_857_600;
const DEFAULT_MAX_OUTPUT = 104_857_600;
const DEFAULT_MAX_INLINE_B64 = 262_144;

function isSafeCoreUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function sanitizeJsonValue(value: unknown, depth = 0): unknown {
  if (depth > 16) {
    throw new MediaError(
      "MD1006_INVALID_TOOL_ARGS",
      "runtime",
      "Maximum tool argument depth exceeded.",
      true,
      { reason: "depth" },
    );
  }
  if (Array.isArray(value)) {
    return value.map((v) => sanitizeJsonValue(v, depth + 1));
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = Object.create(null);
    for (const key of Object.getOwnPropertyNames(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        throw new MediaError(
          "MD1006_INVALID_TOOL_ARGS",
          "runtime",
          `Forbidden key "${key}" rejected.`,
          true,
          { reason: "forbidden_key" },
        );
      }
      out[key] = sanitizeJsonValue(
        (value as Record<string, unknown>)[key],
        depth + 1,
      );
    }
    return out;
  }
  return value;
}

function requireRecord(val: unknown): Record<string, unknown> {
  if (val === null || typeof val !== "object" || Array.isArray(val)) {
    throw new MediaError(
      "MD1006_INVALID_TOOL_ARGS",
      "runtime",
      "Tool arguments must be a JSON object.",
      true,
    );
  }
  return val as Record<string, unknown>;
}

function requireFileRef(args: Record<string, unknown>): string {
  const ref = args["fileRef"];
  if (typeof ref !== "string" || ref.length < 1 || ref.length > 512) {
    throw new MediaError(
      "MD1006_INVALID_TOOL_ARGS",
      "runtime",
      "Invalid or missing fileRef.",
      true,
    );
  }
  return ref;
}

function encodeBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    ).toString("base64");
  }
  let bin = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    bin += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(bin);
}

export function createMediaToolExecutor(
  host: MediaToolHost,
  policy?: MediaToolPolicy,
): MediaToolExecutor {
  const maxInputBytes = policy?.maxInputBytes ?? DEFAULT_MAX_INPUT;
  const maxOutputBytes = policy?.maxOutputBytes ?? DEFAULT_MAX_OUTPUT;
  const maxInlineBase64Bytes =
    policy?.maxInlineBase64Bytes ?? DEFAULT_MAX_INLINE_B64;

  const readInput = async (ref: string): Promise<Uint8Array> => {
    const bytes = await host.getBytes(ref);
    if (bytes.byteLength > maxInputBytes) {
      throw new MediaError(
        "MD1003_INPUT_TOO_LARGE",
        "runtime",
        `Tool input exceeds ${maxInputBytes} bytes.`,
        false,
        { byteLength: bytes.byteLength, maxInputBytes },
      );
    }
    return bytes;
  };

  return {
    tools: MEDIA_IMAGE_TOOL_DEFINITIONS,
    execute: async (name, rawArgs, options) => {
      try {
        const sanitized = requireRecord(sanitizeJsonValue(rawArgs));
        if (name === "media_image_composite_grid") {
          const refs = sanitized["fileRefs"];
          if (!Array.isArray(refs) || refs.length === 0) {
            throw new MediaError(
              "MD1006_INVALID_TOOL_ARGS",
              "runtime",
              "media_image_composite_grid requires fileRefs array.",
              true,
            );
          }
          if (refs.length > 256) {
            throw new MediaError(
              "MD1006_INVALID_TOOL_ARGS",
              "runtime",
              "media_image_composite_grid fileRefs exceeds maximum limit of 256.",
              true,
              { count: refs.length, max: 256 },
            );
          }
          const imgs = await Promise.all(refs.map((r) => readInput(String(r))));
          const grid = await compositeImageGrid(imgs, {
            columns: sanitized["columns"] as number | undefined,
            gapPx: sanitized["gapPx"] as number | undefined,
            tileWidthPx: sanitized["tileWidthPx"] as number | undefined,
            tileHeightPx: sanitized["tileHeightPx"] as number | undefined,
            format: sanitized["format"] as ImageFormat | undefined,
            quality: sanitized["quality"] as number | undefined,
            signal: options?.signal,
            limits: policy?.limits,
          });
          if (grid.byteLength > maxOutputBytes) {
            throw new MediaError(
              "MD1003_INPUT_TOO_LARGE",
              "runtime",
              `Output exceeds ${maxOutputBytes} bytes.`,
              false,
            );
          }
          const outputRef = await host.putBytes(grid.data, {
            mimeType: grid.mimeType,
            byteLength: grid.byteLength,
          });
          return {
            ok: true,
            data: {
              outputRef,
              format: grid.format,
              mimeType: grid.mimeType,
              width: grid.width,
              height: grid.height,
              byteLength: grid.byteLength,
              tileCount: grid.tileCount,
              tiles: grid.tiles,
            },
          };
        }
        const fileRef = requireFileRef(sanitized);

        if (name === "media_image_redact") {
          const bytes = await readInput(fileRef);
          const regions = sanitized[
            "regions"
          ] as readonly ImageRedactionRegion[];
          const res = await redactImageRegions(bytes, regions, {
            format: sanitized["format"] as ImageFormat | undefined,
            quality: sanitized["quality"] as number | undefined,
            signal: options?.signal,
            limits: policy?.limits,
          });
          if (res.byteLength > maxOutputBytes) {
            throw new MediaError(
              "MD1003_INPUT_TOO_LARGE",
              "runtime",
              `Output exceeds ${maxOutputBytes} bytes.`,
              false,
            );
          }
          const outputRef = await host.putBytes(res.data, {
            mimeType: res.mimeType,
            byteLength: res.byteLength,
          });
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              mimeType: res.mimeType,
              width: res.width,
              height: res.height,
              byteLength: res.byteLength,
              metadataStripped: res.metadataStripped,
              redactedCount: res.redactedCount,
            },
          };
        }

        if (name === "media_image_inspect") {
          const bytes = await readInput(fileRef);
          const probe = await probeImage(bytes, {
            signal: options?.signal,
            limits: policy?.limits,
          });
          return {
            ok: true,
            data: probe as unknown as Readonly<Record<string, unknown>>,
          };
        }

        if (name === "media_image_compress") {
          const bytes = await readInput(fileRef);
          const res = await compressImage(bytes, {
            preset: sanitized["preset"] as ImageCompressionPreset | undefined,
            maxWidth: sanitized["maxWidth"] as number | undefined,
            maxHeight: sanitized["maxHeight"] as number | undefined,
            quality: sanitized["quality"] as number | undefined,
            format: sanitized["format"] as ImageFormat | undefined,
            maxBytes: sanitized["maxBytes"] as number | undefined,
            keepOriginalIfSmaller: sanitized["keepOriginalIfSmaller"] as
              | boolean
              | undefined,
            stripMetadata: sanitized["stripMetadata"] as boolean | undefined,
            signal: options?.signal,
            limits: policy?.limits,
          });
          if (res.outputBytes > maxOutputBytes) {
            throw new MediaError(
              "MD1003_INPUT_TOO_LARGE",
              "runtime",
              `Output exceeds ${maxOutputBytes} bytes.`,
              false,
            );
          }
          const outputRef = await host.putBytes(res.bytes, {
            mimeType: res.mimeType,
            byteLength: res.outputBytes,
          });
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              mimeType: res.mimeType,
              width: res.width,
              height: res.height,
              originalWidth: res.originalWidth,
              originalHeight: res.originalHeight,
              originalBytes: res.originalBytes,
              outputBytes: res.outputBytes,
              compressionRatio: res.compressionRatio,
              status: res.status,
              upscalePrevented: res.upscalePrevented,
            },
          };
        }

        if (name === "media_image_transform") {
          const metadataUrl = sanitized["metadataUrl"];
          if (metadataUrl !== undefined) {
            if (
              typeof metadataUrl !== "string" ||
              metadataUrl.length > 1024 ||
              !isSafeCoreUrl(metadataUrl)
            ) {
              throw new MediaError(
                "MD1006_INVALID_TOOL_ARGS",
                "runtime",
                "metadataUrl must use http: or https: scheme.",
                true,
              );
            }
          }
          const bytes = await readInput(fileRef);
          const wmRef = sanitized["watermarkRef"];
          const overlay =
            typeof wmRef === "string" && wmRef.length > 0
              ? await readInput(wmRef)
              : undefined;
          const rawCrop = sanitized["crop"] as CropRect | undefined;
          const width = sanitized["width"] as number | undefined;
          const height = sanitized["height"] as number | undefined;
          const fit = sanitized["fit"] as ResizeFit | undefined;
          const res = await transformImage(bytes, {
            crop: rawCrop,
            resize:
              width !== undefined || height !== undefined || fit !== undefined
                ? { width, height, fit }
                : undefined,
            rotate: sanitized["rotate"] as number | undefined,
            flipHorizontal: sanitized["flipHorizontal"] as boolean | undefined,
            flipVertical: sanitized["flipVertical"] as boolean | undefined,
            adjustments: sanitized["adjustments"] as
              | ImageAdjustments
              | undefined,
            watermark: overlay ? { overlay } : undefined,
            format: sanitized["format"] as ImageFormat | undefined,
            quality: sanitized["quality"] as number | undefined,
            metadata: {
              stripAll:
                (sanitized["stripMetadata"] as boolean | undefined) ?? true,
            },
            signal: options?.signal,
            limits: policy?.limits,
          });
          if (res.byteLength > maxOutputBytes) {
            throw new MediaError(
              "MD1003_INPUT_TOO_LARGE",
              "runtime",
              `Output exceeds ${maxOutputBytes} bytes.`,
              false,
            );
          }
          const outputRef = await host.putBytes(res.data, {
            mimeType: res.mimeType,
            byteLength: res.byteLength,
          });
          const includeBase64 =
            sanitized["includeBase64"] === true &&
            res.byteLength <= maxInlineBase64Bytes;
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              width: res.width,
              height: res.height,
              byteLength: res.byteLength,
              savingsRatio: res.savingsRatio,
              ...(includeBase64 ? { base64: encodeBase64(res.data) } : {}),
            },
          };
        }

        if (name === "media_image_optimize_for_ai") {
          const bytes = await readInput(fileRef);
          const res = await optimizeImageForAi(bytes, {
            preset: sanitized["preset"] as VisionAiPreset | undefined,
            maxLongEdge: sanitized["maxLongEdge"] as number | undefined,
            maxBytes: sanitized["maxBytes"] as number | undefined,
            alignMultiple: sanitized["alignMultiple"] as number | undefined,
            signal: options?.signal,
            limits: policy?.limits,
          });
          if (res.byteLength > maxOutputBytes) {
            throw new MediaError(
              "MD1003_INPUT_TOO_LARGE",
              "runtime",
              `Output exceeds ${maxOutputBytes} bytes.`,
              false,
            );
          }
          const outputRef = await host.putBytes(res.data, {
            mimeType: res.mimeType,
            byteLength: res.byteLength,
          });
          const includeBase64 =
            sanitized["includeBase64"] === true &&
            res.byteLength <= maxInlineBase64Bytes;
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              width: res.width,
              height: res.height,
              byteLength: res.byteLength,
              savingsRatio: res.savingsRatio,
              qualityUsed: res.qualityUsed,
              ...(includeBase64 ? { base64: encodeBase64(res.data) } : {}),
            },
          };
        }

        if (name === "media_image_analyze") {
          const bytes = await readInput(fileRef);
          const analysis = await analyzeImage(bytes, {
            paletteMaxColors: sanitized["paletteMaxColors"] as
              | number
              | undefined,
            placeholderKind: sanitized["placeholderKind"] as
              | "thumbhash"
              | "lqip"
              | "both"
              | undefined,
            fingerprints: sanitized["fingerprints"] as boolean | undefined,
            signal: options?.signal,
            limits: policy?.limits,
          });
          return {
            ok: true,
            data: {
              width: analysis.width,
              height: analysis.height,
              aspectRatio: analysis.aspectRatio,
              palette: analysis.palette,
              thumbhashBase64: analysis.placeholder.thumbhashBase64,
              fingerprints: analysis.fingerprints,
            },
          };
        }

        if (name === "media_image_rasterize_svg") {
          const bytes = await readInput(fileRef);
          const res = await rasterizeVector(bytes, {
            width: sanitized["width"] as number | undefined,
            height: sanitized["height"] as number | undefined,
            scale: sanitized["scale"] as number | undefined,
            format: sanitized["format"] as "webp" | "png" | "jpeg" | undefined,
            quality: sanitized["quality"] as number | undefined,
            signal: options?.signal,
            limits: policy?.limits,
          });
          if (res.byteLength > maxOutputBytes) {
            throw new MediaError(
              "MD1003_INPUT_TOO_LARGE",
              "runtime",
              `Output exceeds ${maxOutputBytes} bytes.`,
              false,
            );
          }
          const outputRef = await host.putBytes(res.data, {
            mimeType: res.mimeType,
            byteLength: res.byteLength,
          });
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              mimeType: res.mimeType,
              width: res.width,
              height: res.height,
              byteLength: res.byteLength,
              verification: res.verification,
            },
          };
        }

        throw new MediaError(
          "MD1006_INVALID_TOOL_ARGS",
          "runtime",
          `Unknown tool name: ${name}`,
          true,
        );
      } catch (err) {
        if (err instanceof MediaError) {
          return {
            ok: false,
            error: {
              code: err.code,
              message: err.message,
              recoverable: err.recoverable,
            },
          };
        }
        return {
          ok: false,
          error: {
            code: "MD1006_INVALID_TOOL_ARGS",
            message: err instanceof Error ? err.message : String(err),
            recoverable: false,
          },
        };
      }
    },
  };
}

export function toGeminiTools(
  tools: readonly MediaToolDefinition[],
): readonly Readonly<Record<string, unknown>>[] {
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      })),
    },
  ];
}

export function toOpenAiTools(
  tools: readonly MediaToolDefinition[],
): readonly Readonly<Record<string, unknown>>[] {
  return tools.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
      strict: true,
    },
  }));
}

export function toAnthropicTools(
  tools: readonly MediaToolDefinition[],
): readonly Readonly<Record<string, unknown>>[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));
}

export function toMcpTools(
  tools: readonly MediaToolDefinition[],
): readonly Readonly<Record<string, unknown>>[] {
  return tools.map((t) => {
    const readOnlyHint =
      t.name === "media_image_inspect" || t.name === "media_image_analyze";
    return {
      name: t.name,
      description: t.description,
      inputSchema: t.parameters,
      annotations: {
        readOnlyHint,
        destructiveHint: false,
        idempotentHint: readOnlyHint,
      },
    };
  });
}
