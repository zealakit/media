import {
  assignAudioToVideo,
  buildVideoContactSheet,
  compressVideo,
  demuxAudioTrack,
  exportVideoAnimation,
  extractVideoFrames,
  formatSubtitles,
  parseSubtitles,
  probeVideo,
  spliceVideo,
  trimVideo,
  validateSubtitles,
} from "../api.js";
import {
  MediaError,
  type AssignAudioFit,
  type AssignAudioMode,
  type FrameExtractStrategy,
  type MediaDomain,
  type MediaErrorCode,
  type VideoCompressionPreset,
  type VideoFrameFormat,
  type VideoTimeSegment,
  type VideoTrimMode,
} from "../types.js";
import {
  VIDEO_TOOL_DEFINITIONS,
  type JsonSchema,
  type MediaToolDefinition,
} from "./schemas.js";

export { VIDEO_TOOL_DEFINITIONS, type JsonSchema, type MediaToolDefinition };

export type MediaToolHost = {
  readonly getBytes: (ref: string) => Promise<Uint8Array>;
  readonly putBytes: (bytes: Uint8Array, mimeType: string) => Promise<string>;
};

export type MediaToolPolicy = {
  readonly maxInputBytes?: number | undefined;
  readonly maxOutputBytes?: number | undefined;
};

export type MediaToolResult =
  | { readonly ok: true; readonly data: unknown }
  | {
      readonly ok: false;
      readonly error: {
        readonly code: MediaErrorCode;
        readonly domain: MediaDomain;
        readonly recoverable: boolean;
        readonly message: string;
        readonly details?: Readonly<Record<string, unknown>> | undefined;
      };
    };

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function sanitizeNullProto(val: unknown, depth = 0): unknown {
  if (depth > 16) {
    throw new MediaError(
      "MD1006_INVALID_TOOL_ARGS",
      "runtime",
      "Tool argument nesting exceeds max depth (16).",
      true,
    );
  }
  if (val === null || typeof val !== "object") {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeNullProto(item, depth + 1));
  }
  const clean = Object.create(null) as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(val)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new MediaError(
        "MD1006_INVALID_TOOL_ARGS",
        "runtime",
        `Forbidden property key "${key}" in tool arguments.`,
        true,
        { key },
      );
    }
    clean[key] = sanitizeNullProto(
      (val as Record<string, unknown>)[key],
      depth + 1,
    );
  }
  return clean;
}

export function createMediaToolExecutor(
  host: MediaToolHost,
  policy?: MediaToolPolicy,
) {
  const maxInputBytes = policy?.maxInputBytes;
  const maxOutputBytes = policy?.maxOutputBytes;
  const limits = maxInputBytes !== undefined ? { maxInputBytes } : undefined;
  const checkOutputBytes = (byteLength: number): void => {
    if (maxOutputBytes !== undefined && byteLength > maxOutputBytes) {
      throw new MediaError(
        "MD1003_INPUT_TOO_LARGE",
        "runtime",
        `Tool output exceeds ${maxOutputBytes} bytes.`,
        false,
        { byteLength, maxOutputBytes },
      );
    }
  };
  const readInput = async (ref: string): Promise<Uint8Array> => {
    const bytes = await host.getBytes(ref);
    if (maxInputBytes !== undefined && bytes.byteLength > maxInputBytes) {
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

  return async function executeMediaTool(
    toolName: string,
    rawArgs: unknown,
  ): Promise<MediaToolResult> {
    try {
      const args = sanitizeNullProto(rawArgs) as Record<string, unknown>;
      if (args === null || typeof args !== "object" || Array.isArray(args)) {
        throw new MediaError(
          "MD1006_INVALID_TOOL_ARGS",
          "runtime",
          "Tool arguments must be a JSON object.",
          true,
        );
      }

      switch (toolName) {
        case "media_video_inspect": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const data = await probeVideo(bytes, { limits });
          return { ok: true, data };
        }
        case "media_video_trim": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await trimVideo(bytes, {
            limits,
            startMs: Number(args["startMs"] ?? 0),
            endMs: Number(args["endMs"] ?? 0),
            mode: args["mode"] as VideoTrimMode | undefined,
            includeAudio:
              typeof args["includeAudio"] === "boolean"
                ? args["includeAudio"]
                : undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(res.data, "video/mp4");
          return {
            ok: true,
            data: {
              outputRef,
              container: res.container,
              actualStartMs: res.actualStartMs,
              actualEndMs: res.actualEndMs,
              durationMs: res.durationMs,
              byteLength: res.byteLength,
            },
          };
        }
        case "media_video_extract_frames": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const frames = await extractVideoFrames(bytes, {
            limits,
            strategy: String(
              args["strategy"] ?? "keyframes",
            ) as FrameExtractStrategy,
            timestampsMs: Array.isArray(args["timestampsMs"])
              ? (args["timestampsMs"] as number[])
              : undefined,
            count:
              typeof args["count"] === "number" ? args["count"] : undefined,
            intervalMs:
              typeof args["intervalMs"] === "number"
                ? args["intervalMs"]
                : undefined,
            sceneDeltaThreshold:
              typeof args["sceneDeltaThreshold"] === "number"
                ? args["sceneDeltaThreshold"]
                : undefined,
            maxDimension:
              typeof args["maxDimension"] === "number"
                ? args["maxDimension"]
                : undefined,
            format: args["format"] as VideoFrameFormat | undefined,
          });
          const outFrames = [];
          let totalFrameBytes = 0;
          for (const f of frames) {
            totalFrameBytes += f.byteLength;
            checkOutputBytes(totalFrameBytes);
            const mime =
              f.format === "raw-rgba"
                ? "application/octet-stream"
                : `image/${f.format}`;
            const outputRef = await host.putBytes(f.data, mime);
            outFrames.push({
              index: f.index,
              timestampMs: f.timestampMs,
              outputRef,
              width: f.width,
              height: f.height,
              byteLength: f.byteLength,
            });
          }
          return { ok: true, data: { frames: outFrames } };
        }
        case "media_video_demux_audio": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await demuxAudioTrack(bytes, {
            limits,
            trackIndex:
              typeof args["trackIndex"] === "number"
                ? args["trackIndex"]
                : undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(res.data, "audio/mp4");
          return {
            ok: true,
            data: {
              outputRef,
              codec: res.codec,
              container: res.container,
              durationMs: res.durationMs,
              sampleRate: res.sampleRate,
              channels: res.channels,
              byteLength: res.byteLength,
            },
          };
        }
        case "media_video_splice": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await spliceVideo(bytes, {
            limits,
            keepSegments: args["keepSegments"] as
              | readonly VideoTimeSegment[]
              | undefined,
            removeSegments: args["removeSegments"] as
              | readonly VideoTimeSegment[]
              | undefined,
            includeAudio:
              typeof args["includeAudio"] === "boolean"
                ? args["includeAudio"]
                : undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(res.data, "video/mp4");
          return {
            ok: true,
            data: {
              outputRef,
              keptSegments: res.keptSegments,
              durationMs: res.durationMs,
              byteLength: res.byteLength,
            },
          };
        }
        case "media_video_export_animation": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await exportVideoAnimation(bytes, {
            limits,
            format: args["format"] as "webp" | "gif" | undefined,
            fps: typeof args["fps"] === "number" ? args["fps"] : undefined,
            maxBytes:
              typeof args["maxBytes"] === "number"
                ? args["maxBytes"]
                : undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(res.data, res.mimeType);
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              mimeType: res.mimeType,
              width: res.width,
              height: res.height,
              frameCount: res.frameCount,
              byteLength: res.byteLength,
            },
          };
        }
        case "media_video_assign_audio": {
          const videoBytes = await readInput(
            String(args["videoFileRef"] ?? ""),
          );
          const audioBytes = await readInput(
            String(args["audioFileRef"] ?? ""),
          );
          const res = await assignAudioToVideo(videoBytes, audioBytes, {
            limits,
            mode: args["mode"] as AssignAudioMode | undefined,
            fit: args["fit"] as AssignAudioFit | undefined,
            audioStartMs:
              typeof args["audioStartMs"] === "number"
                ? args["audioStartMs"]
                : undefined,
            audioOffsetMs:
              typeof args["audioOffsetMs"] === "number"
                ? args["audioOffsetMs"]
                : undefined,
            audioTrackIndex:
              typeof args["audioTrackIndex"] === "number"
                ? args["audioTrackIndex"]
                : undefined,
            language:
              typeof args["language"] === "string"
                ? args["language"]
                : undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(res.data, "video/mp4");
          return {
            ok: true,
            data: {
              outputRef,
              container: res.container,
              durationMs: res.durationMs,
              videoDurationMs: res.videoDurationMs,
              audioDurationMs: res.audioDurationMs,
              audioCodec: res.audioCodec,
              sampleRate: res.sampleRate,
              channels: res.channels,
              audioTrackCount: res.audioTrackCount,
              byteLength: res.byteLength,
            },
          };
        }
        case "media_video_subtitles": {
          const text = String(args["text"] ?? "");
          const textBytes = new TextEncoder().encode(text).byteLength;
          if (maxInputBytes !== undefined && textBytes > maxInputBytes) {
            throw new MediaError(
              "MD1003_INPUT_TOO_LARGE",
              "runtime",
              `Subtitle text exceeds ${maxInputBytes} bytes.`,
              false,
              { byteLength: textBytes, maxInputBytes },
            );
          }
          const cues = await parseSubtitles(text);
          const validation = validateSubtitles(cues, {
            durationMs:
              typeof args["durationMs"] === "number"
                ? args["durationMs"]
                : undefined,
            minCueDurationMs:
              typeof args["minCueDurationMs"] === "number"
                ? args["minCueDurationMs"]
                : undefined,
            autoResolveOverlaps: args["autoResolveOverlaps"] === true,
          });
          const outFormat =
            (args["outputFormat"] as "srt" | "vtt" | undefined) ?? "vtt";
          const formatted = await formatSubtitles(
            validation.resolvedCues,
            outFormat,
          );
          return {
            ok: true,
            data: {
              valid: validation.valid,
              issues: validation.issues,
              cueCount: validation.resolvedCues.length,
              formatted,
            },
          };
        }
        case "media_video_contact_sheet": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await buildVideoContactSheet(bytes, {
            limits,
            count:
              typeof args["count"] === "number" ? args["count"] : undefined,
            columns:
              typeof args["columns"] === "number" ? args["columns"] : undefined,
            cellMaxDimension:
              typeof args["cellMaxDimension"] === "number"
                ? args["cellMaxDimension"]
                : undefined,
            showTimestamps:
              typeof args["showTimestamps"] === "boolean"
                ? args["showTimestamps"]
                : undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(res.data, res.mimeType);
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              mimeType: res.mimeType,
              width: res.width,
              height: res.height,
              byteLength: res.byteLength,
              tiles: res.tiles,
            },
          };
        }
        case "media_video_compress": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await compressVideo(bytes, {
            limits,
            preset: args["preset"] as VideoCompressionPreset | undefined,
            maxWidth:
              typeof args["maxWidth"] === "number"
                ? args["maxWidth"]
                : undefined,
            maxHeight:
              typeof args["maxHeight"] === "number"
                ? args["maxHeight"]
                : undefined,
            targetFps:
              typeof args["targetFps"] === "number"
                ? args["targetFps"]
                : undefined,
            targetBitrateBps:
              typeof args["targetBitrateBps"] === "number"
                ? args["targetBitrateBps"]
                : undefined,
            skipIfSmallerOrEqual:
              typeof args["skipIfSmallerOrEqual"] === "boolean"
                ? args["skipIfSmallerOrEqual"]
                : undefined,
          });
          checkOutputBytes(res.outputBytes);
          const outputRef = await host.putBytes(res.bytes, res.mimeType);
          return {
            ok: true,
            data: {
              outputRef,
              mimeType: res.mimeType,
              width: res.width,
              height: res.height,
              originalWidth: res.originalWidth,
              originalHeight: res.originalHeight,
              originalBytes: res.originalBytes,
              outputBytes: res.outputBytes,
              targetBitrateBps: res.targetBitrateBps,
              status: res.status,
              upscalePrevented: res.upscalePrevented,
              transcoded: res.transcoded,
            },
          };
        }
        default:
          throw new MediaError(
            "MD1006_INVALID_TOOL_ARGS",
            "runtime",
            `Unknown video tool: ${toolName}`,
            true,
          );
      }
    } catch (err) {
      if (err instanceof MediaError) {
        return {
          ok: false,
          error: {
            code: err.code,
            domain: err.domain,
            recoverable: err.recoverable,
            message: err.message,
            details: err.details,
          },
        };
      }
      return {
        ok: false,
        error: {
          code: "MD1004_WASM_TRAP",
          domain: "runtime",
          recoverable: false,
          message: err instanceof Error ? err.message : String(err),
        },
      };
    }
  };
}

export function toGeminiTools(
  defs: readonly MediaToolDefinition[] = VIDEO_TOOL_DEFINITIONS,
) {
  return defs.map((t) => ({
    name: t.name,
    description: t.description,
    parametersJsonSchema: t.inputSchema,
  }));
}

export function toOpenAiTools(
  defs: readonly MediaToolDefinition[] = VIDEO_TOOL_DEFINITIONS,
) {
  return defs.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.inputSchema,
    },
  }));
}

export function toAnthropicTools(
  defs: readonly MediaToolDefinition[] = VIDEO_TOOL_DEFINITIONS,
) {
  return defs.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema,
  }));
}

export function toMcpTools(
  defs: readonly MediaToolDefinition[] = VIDEO_TOOL_DEFINITIONS,
) {
  return defs.map((t) => {
    const readOnlyHint =
      t.name === "media_video_inspect" ||
      t.name === "media_video_extract_frames";
    return {
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: {
        readOnlyHint,
        destructiveHint: false,
        idempotentHint: readOnlyHint,
      },
    };
  });
}
