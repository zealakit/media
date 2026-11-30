#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUBLIC_UNITS = [
  "",
  "packages/image",
  "packages/video",
  "packages/audio",
  "packages/image-vanilla",
  "packages/image-react",
  "packages/image-vue",
  "packages/image-svelte",
  "packages/video-vanilla",
  "packages/video-react",
  "packages/video-vue",
  "packages/video-svelte",
  "packages/audio-vanilla",
  "packages/audio-react",
  "packages/audio-vue",
  "packages/audio-svelte",
];

if (!existsSync(path.join(root, "README.md"))) {
  console.log("check-readmes: READMEs not yet authored (scheduled in 10-1).");
  process.exit(0);
}

const failures = [];
for (const unit of PUBLIC_UNITS) {
  const dir = unit ? path.join(root, unit) : root;
  const en = path.join(dir, "README.md");
  const vi = path.join(dir, "README_VI.md");
  const cn = path.join(dir, "README_CN.md");
  for (const f of [en, vi, cn]) {
    if (!existsSync(f)) {
      failures.push(`Missing ${path.relative(root, f)}`);
    } else {
      const txt = readFileSync(f, "utf8");
      if (txt.includes(".agents/skills")) {
        failures.push(
          `${path.relative(root, f)}: forbidden .agents/skills link`,
        );
      }
    }
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(
  `check-readmes: verified ${PUBLIC_UNITS.length * 3} trilingual README files.`,
);
