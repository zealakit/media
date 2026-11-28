#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const packagesDir = path.join(root, "packages");

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    if (entry === "vendor") continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (/\.(js|d\.ts|svelte)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const failures = [];
if (existsSync(packagesDir)) {
  for (const name of readdirSync(packagesDir)) {
    if (!/(vanilla|react|vue|svelte)$/.test(name)) continue;
    const distDir = path.join(packagesDir, name, "dist");
    for (const file of walk(distDir)) {
      const text = readFileSync(file, "utf8");
      if (text.includes("@zealakit/media-ui-core")) {
        failures.push(
          `${path.relative(root, file)}: unresolved @zealakit/media-ui-core specifier`,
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
  "check-vendored-core: all adapter dist/ outputs are cleanly vendored.",
);
