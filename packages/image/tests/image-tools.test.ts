import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { disposeImageWorkers } from "../dist/index.js";
import {
  createMediaToolExecutor,
  toAnthropicTools,
  toGeminiTools,
  toMcpTools,
  toOpenAiTools,
} from "../dist/tools/index.js";

const MINIMAL_1X1_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44,
  0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d,
  0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42,
  0x60, 0x82,
]);

after(async () => {
  await disposeImageWorkers();
});

describe("@zealakit/media-image/tools", () => {
  it("[MD-TOOL-01] [MD-TOOL-03] schemas satisfy Draft 2020-12 and provider adapters", () => {
    const exec = createMediaToolExecutor({
      getBytes: async () => MINIMAL_1X1_PNG,
      putBytes: async () => "out_1",
    });
    assert.equal(exec.tools.length, 8);
    for (const def of exec.tools) {
      assert.equal(def.parameters["additionalProperties"], false);
      assert.equal(JSON.stringify(def.parameters).includes("$ref"), false);
    }
    assert.equal(toGeminiTools(exec.tools).length, 1);
    assert.equal(toOpenAiTools(exec.tools).length, 8);
    assert.equal(toAnthropicTools(exec.tools).length, 8);
    assert.equal(toMcpTools(exec.tools).length, 8);
  });

  it("[MD-TOOL-04] EC-MED-18: rejects __proto__ keys without polluting Object.prototype", async () => {
    const exec = createMediaToolExecutor({
      getBytes: async () => MINIMAL_1X1_PNG,
      putBytes: async () => "out_1",
    });
    const malicious = JSON.parse(
      '{"fileRef":"x","__proto__":{"polluted":true}}',
    ) as unknown;
    const res = await exec.execute("media_image_inspect", malicious);
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.code, "MD1006_INVALID_TOOL_ARGS");
    }
    assert.equal(({} as Record<string, unknown>)["polluted"], undefined);
  });

  it("[MD-TOOL-05] rejects unsafe javascript: metadataUrl", async () => {
    const exec = createMediaToolExecutor({
      getBytes: async () => MINIMAL_1X1_PNG,
      putBytes: async () => "out_1",
    });
    const res = await exec.execute("media_image_transform", {
      fileRef: "in_1",
      metadataUrl: ["javascript", ":alert(1)"].join(""),
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.code, "MD1006_INVALID_TOOL_ARGS");
    }
  });

  it("[MD-TOOL-02] [MD-IMG-06] optimize_for_ai vision-low and base64 cap", async () => {
    const store = new Map<string, Uint8Array>([["in_1", MINIMAL_1X1_PNG]]);
    const exec = createMediaToolExecutor(
      {
        getBytes: async (ref) => store.get(ref) ?? new Uint8Array(0),
        putBytes: async (bytes) => {
          store.set("out_1", bytes);
          return "out_1";
        },
      },
      { maxInlineBase64Bytes: 10 },
    );
    const res = await exec.execute("media_image_optimize_for_ai", {
      fileRef: "in_1",
      preset: "vision-low",
      includeBase64: true,
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.data["outputRef"], "out_1");
      assert.equal(res.data["base64"], undefined);
    }
  });
});
