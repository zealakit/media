#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const specPath = path.join(path.dirname(root), "_spec", "media-spec.md");
if (!existsSync(specPath)) {
  console.log("check-spec: _spec/media-spec.md not found adjacent; skipping.");
  process.exit(0);
}

const specText = readFileSync(specPath, "utf8");
const validIds = new Set(
  [...specText.matchAll(/\[(MD-[A-Z]+-\d+)\]/g)].map((m) => m[1]),
);

function walkTests(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist") continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walkTests(full, out);
    else if (/\.test\.(ts|js|mjs)$/.test(entry)) out.push(full);
  }
  return out;
}

const failures = [];
const packagesDir = path.join(root, "packages");
if (existsSync(packagesDir)) {
  for (const file of walkTests(packagesDir)) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\[(MD-[A-Z]+-\d+)\]/g)) {
      if (!validIds.has(m[1])) {
        failures.push(
          `${path.relative(root, file)}: unknown spec ID [${m[1]}]`,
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
  `check-spec: validated against ${validIds.size} [MD-*] spec rules.`,
);
