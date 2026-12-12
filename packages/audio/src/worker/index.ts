import { MediaError } from "../types.js";
import {
  callAudAnalyzeSegments,
  callAudCompress,
  callAudConvert,
  callAudDecodePcmF32,
  callAudDetectSilence,
  callAudDetectSpeakerHints,
  callAudEnhanceSpeech,
  callAudMeasureLoudness,
  callAudNormalizeAudio,
  callAudProbe,
  callAudSplitForStt,
  callAudTrimSilence,
  callAudWaveformPeaks,
  setAudioWasmSource,
} from "../wasm-bridge.js";

export type WorkerRequest = {
  readonly id: number;
  readonly op: string;
  readonly payload: unknown;
};

export async function dispatchAudioWorkerOp(
  op: string,
  payload: unknown,
): Promise<unknown> {
  const p = (payload ?? {}) as Record<string, unknown>;
  switch (op) {
    case "init":
      setAudioWasmSource(
        p["source"] as Parameters<typeof setAudioWasmSource>[0],
      );
      return null;
    case "probe":
      return callAudProbe(p["bytes"] as Uint8Array);
    case "decodePcm":
      return callAudDecodePcmF32(p["bytes"] as Uint8Array);
    case "convert":
      return callAudConvert(p["bytes"] as Uint8Array, p["options"] ?? {});
    case "detectSilence":
      return callAudDetectSilence(p["bytes"] as Uint8Array, p["options"] ?? {});
    case "trimSilence":
      return callAudTrimSilence(p["bytes"] as Uint8Array, p["options"] ?? {});
    case "splitForStt":
      return callAudSplitForStt(p["bytes"] as Uint8Array, p["options"] ?? {});
    case "waveformPeaks":
      return callAudWaveformPeaks(p["bytes"] as Uint8Array, p["options"] ?? {});
    case "measureLoudness":
      return callAudMeasureLoudness(p["bytes"] as Uint8Array);
    case "normalizeAudio":
      return callAudNormalizeAudio(
        p["bytes"] as Uint8Array,
        p["options"] ?? {},
      );
    case "detectSpeakerHints":
      return callAudDetectSpeakerHints(
        p["bytes"] as Uint8Array,
        p["options"] ?? {},
      );
    case "enhanceSpeech":
      return callAudEnhanceSpeech(p["bytes"] as Uint8Array, p["options"] ?? {});
    case "analyzeSegments":
      return callAudAnalyzeSegments(
        p["bytes"] as Uint8Array,
        p["options"] ?? {},
      );
    case "compress":
      return callAudCompress(p["bytes"] as Uint8Array, p["options"] ?? {});
    default:
      throw new MediaError(
        "MD1006_INVALID_TOOL_ARGS",
        "runtime",
        `Unknown audio op: ${op}`,
        true,
      );
  }
}

export function serializeWorkerError(err: unknown) {
  if (err instanceof MediaError) {
    return {
      code: err.code,
      domain: err.domain,
      recoverable: err.recoverable,
      message: err.message,
      details: err.details,
    };
  }
  return {
    code: "MD1004_WASM_TRAP",
    domain: "runtime",
    recoverable: false,
    message: err instanceof Error ? err.message : String(err),
    details: {},
  };
}
