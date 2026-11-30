#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CORES = [
  { dir: "image", pkg: "@zealakit/media-image" },
  { dir: "video", pkg: "@zealakit/media-video" },
  { dir: "audio", pkg: "@zealakit/media-audio" },
];

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const failures = [];
for (const core of CORES) {
  const srcDir = path.join(root, "packages", core.dir, "src");
  const others = CORES.filter((c) => c.dir !== core.dir).map((c) => c.pkg);
  for (const file of walk(srcDir)) {
    const text = readFileSync(file, "utf8");
    for (const other of others) {
      if (text.includes(other)) {
        failures.push(
          `${path.relative(root, file)}: forbidden cross-core reference to ${other}`,
        );
      }
    }
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("check-domains: zero cross-domain imports in Universal Cores.");
