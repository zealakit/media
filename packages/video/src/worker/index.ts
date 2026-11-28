import { MediaError } from "../types.js";
import {
  demuxAudioFromBuffer,
  probeVideoInput,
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
