import {
  dispatchAudioWorkerOp,
  serializeWorkerError,
  type WorkerRequest,
} from "./index.js";

type WorkerSelfScope = {
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
};

const scope = globalThis as unknown as WorkerSelfScope;

if (typeof scope.postMessage === "function") {
  scope.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
    const { id, op, payload } = ev.data;
    try {
      const result = await dispatchAudioWorkerOp(op, payload);
      if (result instanceof Uint8Array) {
        const copy = new Uint8Array(result);
        scope.postMessage({ id, ok: true, result: copy }, [copy.buffer]);
      } else if (
        result !== null &&
        typeof result === "object" &&
        "mins" in result &&
        "maxs" in result &&
        "rms" in result
      ) {
        const p = result as {
          readonly mins: Float32Array;
          readonly maxs: Float32Array;
          readonly rms: Float32Array;
        };
        scope.postMessage({ id, ok: true, result }, [
          p.mins.buffer as ArrayBuffer,
          p.maxs.buffer as ArrayBuffer,
          p.rms.buffer as ArrayBuffer,
        ]);
      } else {
        scope.postMessage({ id, ok: true, result });
      }
    } catch (err) {
      scope.postMessage({ id, ok: false, error: serializeWorkerError(err) });
    }
  };
}
