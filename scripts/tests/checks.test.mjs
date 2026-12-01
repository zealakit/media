import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.dirname(
  path.dirname(path.dirname(fileURLToPath(import.meta.url))),
);

describe("media check scripts", () => {
  for (const script of [
    "check-deps.mjs",
    "check-domains.mjs",
    "check-dom-private.mjs",
    "check-html-sinks.mjs",
    "check-file-names.mjs",
    "check-isolation.mjs",
    "check-spec.mjs",
    "check-size-regression.mjs",
    "check-local-engine.mjs",
    "check-cargo-publish.mjs",
  ]) {
    it(`${script} exits 0`, () => {
      const res = spawnSync("node", [path.join("scripts", script)], {
        cwd: root,
        encoding: "utf8",
      });
      assert.equal(res.status, 0, res.stderr || res.stdout);
    });
  }
});
