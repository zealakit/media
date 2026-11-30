import { handleImageWorkerRequest } from "./index.js";
import type { ImageWorkerRequest } from "./index.js";

const scope = globalThis as unknown as {
  onmessage: ((ev: { readonly data: ImageWorkerRequest }) => void) | null;
  postMessage: (msg: unknown, transfer?: readonly Transferable[]) => void;
};

scope.onmessage = (ev) => {
  void handleImageWorkerRequest(ev.data).then((resp) => {
    if (resp) {
      scope.postMessage(resp, resp.type === "result" ? [...resp.transfer] : []);
    }
  });
};
