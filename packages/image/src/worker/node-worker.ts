import type { Transferable as NodeTransferable } from "node:worker_threads";
import { parentPort } from "node:worker_threads";
import { handleImageWorkerRequest } from "./index.js";
import type { ImageWorkerRequest } from "./index.js";

if (parentPort) {
  const port = parentPort;
  port.on("message", (req: ImageWorkerRequest) => {
    void handleImageWorkerRequest(req).then((resp) => {
      if (resp) {
        const list = resp.type === "result" ? [...resp.transfer] : [];
        port.postMessage(resp, list as unknown as NodeTransferable[]);
      }
    });
  });
}
