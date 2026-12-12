import { MediaError } from "../types.js";
import {
  demuxAudioFromBuffer,
  probeVideoInput,
  runAssignAudioWasm,
  runBuildContactSheetWasm,
  runEvaluateFrameQualityWasm,
  runExportAnimationWasm,
  runFormatSubtitlesWasm,
  runParseSubtitlesWasm,
  runPlanVideoCompressWasm,
  runRemapSubtitlesWasm,
  runSpliceVideoWasm,
  runValidateSubtitlesWasm,
  setVideoWasmSource,
  trimVideoKeyframe,
} from "../wasm-bridge.js";

export type WorkerRequest = {
  readonly id: number;
  readonly op: string;
  readonly payload: unknown;
};

export async function dispatchVideoWorkerOp(
  op: string,
  payload: unknown,
): Promise<unknown> {
  const p = (payload ?? {}) as Record<string, unknown>;
  switch (op) {
    case "init":
      setVideoWasmSource(
        p["source"] as Parameters<typeof setVideoWasmSource>[0],
      );
      return null;
    case "probe":
      return probeVideoInput(
        p["input"] as Parameters<typeof probeVideoInput>[0],
        p["limits"] as Parameters<typeof probeVideoInput>[1],
      );
    case "trimKeyframe":
      return trimVideoKeyframe(
        p["bytes"] as Uint8Array,
        p["options"] as Parameters<typeof trimVideoKeyframe>[1],
      );
    case "demuxAudio":
      return demuxAudioFromBuffer(
        p["bytes"] as Uint8Array,
        (p["trackIndex"] as number) ?? 0,
      );
    case "splice":
      return runSpliceVideoWasm(p["bytes"] as Uint8Array, p["options"] ?? {});
    case "planCompress":
      return runPlanVideoCompressWasm(
        p["bytes"] as Uint8Array,
        (p["options"] as Record<string, unknown>) ?? {},
      );
    case "parseSubtitles":
      return runParseSubtitlesWasm(
        p["text"] as string,
        p["format"] as string | undefined,
      );
    case "formatSubtitles":
      return runFormatSubtitlesWasm(
        p["cues"],
        (p["format"] as string) ?? "vtt",
      );
    case "remapSubtitles":
      return runRemapSubtitlesWasm(p["cues"], p["keptSegments"]);
    case "exportAnimation":
      return runExportAnimationWasm(
        p["packedRgba"] as Uint8Array,
        p["width"] as number,
        p["height"] as number,
        p["options"] ?? {},
      );
    case "assignAudio":
      return runAssignAudioWasm(
        p["videoBytes"] as Uint8Array,
        p["audioBytes"] as Uint8Array,
        p["options"] ?? {},
      );
    case "validateSubtitles":
      return runValidateSubtitlesWasm(
        p["cues"] as Parameters<typeof runValidateSubtitlesWasm>[0],
        p["options"] as Parameters<typeof runValidateSubtitlesWasm>[1],
      );
    case "evaluateFrameQuality":
      return runEvaluateFrameQualityWasm(
        p["rgba"] as Uint8Array,
        p["width"] as number,
        p["height"] as number,
        p["filter"] as Parameters<typeof runEvaluateFrameQualityWasm>[3],
      );
    case "buildContactSheet":
      return runBuildContactSheetWasm(
        p["packedRgba"] as Uint8Array,
        p["options"] as Parameters<typeof runBuildContactSheetWasm>[1],
      );
    default:
      throw new MediaError(
        "MD1006_INVALID_TOOL_ARGS",
        "runtime",
        `Unknown video op: ${op}`,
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
