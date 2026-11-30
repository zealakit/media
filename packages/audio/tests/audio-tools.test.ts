import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import { disposeAudioWorkers } from "../dist/index.js";
import {
  AUDIO_TOOL_DEFINITIONS,
  createMediaToolExecutor,
  toAnthropicTools,
  toGeminiTools,
  toMcpTools,
  toOpenAiTools,
} from "../dist/tools/index.js";

after(async () => {
  await disposeAudioWorkers();
});

describe("@zealakit/media-audio /tools AI catalog & security", () => {
  test("[MD-TOOL-01] exposes all 8 audio tools across 4 provider formats", () => {
    assert.equal(AUDIO_TOOL_DEFINITIONS.length, 8);
    assert.equal(toGeminiTools().length, 8);
    assert.equal(toOpenAiTools().length, 8);
    assert.equal(toAnthropicTools().length, 8);
    assert.equal(toMcpTools().length, 8);
  });

  test("EC-MED-18 rejects __proto__, constructor, prototype in tool args", async () => {
    const exec = createMediaToolExecutor({
      getBytes: async () => new Uint8Array(0),
      putBytes: async () => "out-0",
    });

    const badPayload = JSON.parse(
      '{"fileRef":"a.wav","__proto__":{"polluted":true}}',
    ) as unknown;
    const res = await exec("media_audio_inspect", badPayload);
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.code, "MD1006_INVALID_TOOL_ARGS");
    }
  });
});
