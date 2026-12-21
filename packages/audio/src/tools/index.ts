import {
  analyzeAudioSegments,
  compressAudio,
  convertAudio,
  detectSpeakerHints,
  enhanceSpeech,
  normalizeAudio,
  probeAudio,
  splitAudioForStt,
  trimSilence,
} from "../api.js";
import {
  MediaError,
  type AudioCompressionPreset,
  type AudioOutputFormat,
  type MediaDomain,
  type MediaErrorCode,
} from "../types.js";
import {
  AUDIO_TOOL_DEFINITIONS,
  type JsonSchema,
  type MediaToolDefinition,
} from "./schemas.js";

export { AUDIO_TOOL_DEFINITIONS, type JsonSchema, type MediaToolDefinition };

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

function mimeForFormat(fmt: AudioOutputFormat): string {
  switch (fmt) {
    case "ogg":
      return "audio/ogg";
    case "mp3":
      return "audio/mpeg";
    default:
      return "audio/wav";
  }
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
        case "media_audio_inspect": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const data = await probeAudio(bytes, { limits });
          return { ok: true, data };
        }
        case "media_audio_convert": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const format = String(args["format"] ?? "wav") as AudioOutputFormat;
          const res = await convertAudio(bytes, {
            limits,
            format,
            sampleRate:
              typeof args["sampleRate"] === "number"
                ? args["sampleRate"]
                : undefined,
            channels:
              args["channels"] === 1 || args["channels"] === 2
                ? args["channels"]
                : undefined,
            startMs:
              typeof args["startMs"] === "number" ? args["startMs"] : undefined,
            endMs:
              typeof args["endMs"] === "number" ? args["endMs"] : undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(
            res.data,
            mimeForFormat(res.format),
          );
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              durationMs: res.durationMs,
              sampleRate: res.sampleRate,
              channels: res.channels,
              byteLength: res.byteLength,
            },
          };
        }
        case "media_audio_trim_silence": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const before = await probeAudio(bytes, { limits });
          const res = await trimSilence(bytes, {
            limits,
            thresholdDb:
              typeof args["thresholdDb"] === "number"
                ? args["thresholdDb"]
                : undefined,
            minSilenceDurationMs:
              typeof args["minSilenceDurationMs"] === "number"
                ? args["minSilenceDurationMs"]
                : undefined,
            mode:
              args["mode"] === "all" || args["mode"] === "edges"
                ? args["mode"]
                : undefined,
            maxInternalSilenceMs:
              typeof args["maxInternalSilenceMs"] === "number"
                ? args["maxInternalSilenceMs"]
                : undefined,
            format: args["format"] as AudioOutputFormat | undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(
            res.data,
            mimeForFormat(res.format),
          );
          return {
            ok: true,
            data: {
              outputRef,
              durationMs: res.durationMs,
              removedSilenceMs: Math.max(0, before.durationMs - res.durationMs),
              byteLength: res.byteLength,
            },
          };
        }
        case "media_audio_split_for_stt": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await splitAudioForStt(bytes, {
            limits,
            format: args["format"] as AudioOutputFormat | undefined,
            sampleRate:
              typeof args["sampleRate"] === "number"
                ? args["sampleRate"]
                : undefined,
            maxChunkDurationMs:
              typeof args["maxChunkDurationMs"] === "number"
                ? args["maxChunkDurationMs"]
                : undefined,
            maxChunkBytes:
              typeof args["maxChunkBytes"] === "number"
                ? args["maxChunkBytes"]
                : undefined,
          });
          const mime = mimeForFormat(res.format);
          const outChunks = [];
          let totalChunkBytes = 0;
          for (const c of res.chunks) {
            totalChunkBytes += c.byteLength;
            checkOutputBytes(totalChunkBytes);
            const outputRef = await host.putBytes(c.data, mime);
            outChunks.push({
              index: c.index,
              outputRef,
              startMs: c.startMs,
              endMs: c.endMs,
              durationMs: c.durationMs,
              byteLength: c.byteLength,
            });
          }
          return {
            ok: true,
            data: { totalDurationMs: res.totalDurationMs, chunks: outChunks },
          };
        }
        case "media_audio_normalize": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await normalizeAudio(bytes, {
            limits,
            targetLufs:
              typeof args["targetLufs"] === "number"
                ? args["targetLufs"]
                : undefined,
            truePeakLimitDb:
              typeof args["truePeakLimitDb"] === "number"
                ? args["truePeakLimitDb"]
                : undefined,
            highPassHz:
              typeof args["highPassHz"] === "number"
                ? args["highPassHz"]
                : undefined,
            lowPassHz:
              typeof args["lowPassHz"] === "number"
                ? args["lowPassHz"]
                : undefined,
            noiseGateDb:
              typeof args["noiseGateDb"] === "number"
                ? args["noiseGateDb"]
                : undefined,
            format: args["format"] as AudioOutputFormat | undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(
            res.data,
            mimeForFormat(res.format),
          );
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              measurement: res.measurement,
              byteLength: res.byteLength,
            },
          };
        }
        case "media_audio_speaker_hints": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const hints = await detectSpeakerHints(bytes, {
            limits,
            minTurnMs:
              typeof args["minTurnMs"] === "number"
                ? args["minTurnMs"]
                : undefined,
            sensitivity:
              typeof args["sensitivity"] === "number"
                ? args["sensitivity"]
                : undefined,
          });
          return {
            ok: true,
            data: { hints },
          };
        }
        case "media_audio_enhance_speech": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await enhanceSpeech(bytes, {
            limits,
            targetLufs:
              typeof args["targetLufs"] === "number"
                ? args["targetLufs"]
                : undefined,
            maxSegmentGainDb:
              typeof args["maxSegmentGainDb"] === "number"
                ? args["maxSegmentGainDb"]
                : undefined,
            maxTruePeakDbtp:
              typeof args["maxTruePeakDbtp"] === "number"
                ? args["maxTruePeakDbtp"]
                : undefined,
            format: args["format"] as AudioOutputFormat | undefined,
            sampleRate:
              typeof args["sampleRate"] === "number"
                ? args["sampleRate"]
                : undefined,
          });
          checkOutputBytes(res.byteLength);
          const outputRef = await host.putBytes(
            res.data,
            mimeForFormat(res.format),
          );
          return {
            ok: true,
            data: {
              outputRef,
              format: res.format,
              measurement: res.measurement,
              leveledSegmentCount: res.leveledSegmentCount,
              noiseFloorDb: res.noiseFloorDb,
              byteLength: res.byteLength,
            },
          };
        }
        case "media_audio_analyze_segments": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await analyzeAudioSegments(bytes, {
            limits,
            thresholdDb:
              typeof args["thresholdDb"] === "number"
                ? args["thresholdDb"]
                : undefined,
            minSilenceDurationMs:
              typeof args["minSilenceDurationMs"] === "number"
                ? args["minSilenceDurationMs"]
                : undefined,
            minTurnMs:
              typeof args["minTurnMs"] === "number"
                ? args["minTurnMs"]
                : undefined,
          });
          return {
            ok: true,
            data: res as unknown as Readonly<Record<string, unknown>>,
          };
        }
        case "media_audio_compress": {
          const bytes = await readInput(String(args["fileRef"] ?? ""));
          const res = await compressAudio(bytes, {
            limits,
            preset: args["preset"] as AudioCompressionPreset | undefined,
            format: args["format"] as "wav" | "ogg" | undefined,
            targetSampleRate:
              typeof args["targetSampleRate"] === "number"
                ? args["targetSampleRate"]
                : undefined,
            targetChannels:
              args["targetChannels"] === 1 || args["targetChannels"] === 2
                ? args["targetChannels"]
                : undefined,
            bitDepth:
              args["bitDepth"] === 8 || args["bitDepth"] === 16
                ? args["bitDepth"]
                : undefined,
            targetBitrateKbps:
              typeof args["targetBitrateKbps"] === "number"
                ? args["targetBitrateKbps"]
                : undefined,
            keepOriginalIfSmaller:
              typeof args["keepOriginalIfSmaller"] === "boolean"
                ? args["keepOriginalIfSmaller"]
                : undefined,
          });
          checkOutputBytes(res.outputBytes);
          const outputRef = await host.putBytes(res.bytes, res.mimeType);
          return {
            ok: true,
            data: {
              outputRef,
              mimeType: res.mimeType,
              sampleRate: res.sampleRate,
              channels: res.channels,
              originalSampleRate: res.originalSampleRate,
              originalChannels: res.originalChannels,
              originalBytes: res.originalBytes,
              outputBytes: res.outputBytes,
              status: res.status,
              upscalePrevented: res.upscalePrevented,
            },
          };
        }
        default:
          throw new MediaError(
            "MD1006_INVALID_TOOL_ARGS",
            "runtime",
            `Unknown audio tool: ${toolName}`,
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
  defs: readonly MediaToolDefinition[] = AUDIO_TOOL_DEFINITIONS,
) {
  return defs.map((t) => ({
    name: t.name,
    description: t.description,
    parametersJsonSchema: t.inputSchema,
  }));
}

export function toOpenAiTools(
  defs: readonly MediaToolDefinition[] = AUDIO_TOOL_DEFINITIONS,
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
  defs: readonly MediaToolDefinition[] = AUDIO_TOOL_DEFINITIONS,
) {
  return defs.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema,
  }));
}

export function toMcpTools(
  defs: readonly MediaToolDefinition[] = AUDIO_TOOL_DEFINITIONS,
) {
  return defs.map((t) => {
    const readOnlyHint =
      t.name === "media_audio_inspect" ||
      t.name === "media_audio_analyze_segments" ||
      t.name === "media_audio_speaker_hints";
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
