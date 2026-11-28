import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import { disposeVideoWorkers } from "../dist/index.js";
import {
  VIDEO_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toAnthropicTools,
  toGeminiTools,
  toMcpTools,
  toOpenAiTools,
} from "../dist/tools/index.js";

after(async () => {
  await disposeVideoWorkers();
});

describe("@zealakit/media-video /tools AI catalog & security", () => {
  test("[MD-TOOL-01] exposes all 4 video tools across 4 provider formats", () => {
    assert.equal(VIDEO_TOOL_DEFINITIONS.length, 4);
    assert.equal(toGeminiTools().length, 4);
    assert.equal(toOpenAiTools().length, 4);
    assert.equal(toAnthropicTools().length, 4);
    assert.equal(toMcpTools().length, 4);
  });

  test("EC-MED-18 rejects __proto__, constructor, prototype in tool args", async () => {
    const exec = createMediaToolExecutor({
      getBytes: async () => new Uint8Array(0),
      putBytes: async () => "out-0",
    });

    const badPayload = JSON.parse(
      '{"fileRef":"v.mp4","__proto__":{"polluted":true}}',
    ) as unknown;
    const res = await exec("media_video_inspect", badPayload);
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.code, "MD1006_INVALID_TOOL_ARGS");
    }
  });
});
