#!/usr/bin/env node
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const coreDist = joinPath(root, "packages", "ui-core", "dist");
const SPECIFIER_RE = /(["'])@zealakit\/media-ui-core\1/g;

function joinPath(...parts) {
  return path.join(...parts);
}

function rewrite(dir, vendorPath) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "vendor") {
        continue;
      }
      rewrite(full, vendorPath);
      continue;
    }
    if (!/\.(?:js|d\.ts|svelte)$/.test(entry)) {
      continue;
    }
    const source = readFileSync(full, "utf8");
    if (!source.includes("@zealakit/media-ui-core")) {
      continue;
    }
    const replacement = path
      .relative(path.dirname(full), path.join(vendorPath, "index.js"))
      .split(path.sep)
      .join("/");
    const spec = replacement.startsWith(".") ? replacement : `./${replacement}`;
    const next = source.replace(SPECIFIER_RE, JSON.stringify(spec));
    writeFileSync(full, next);
  }
}

function vendorInto(targetRel) {
  const adapterDist = path.join(root, targetRel, "dist");
  if (!existsSync(adapterDist)) {
    return false;
  }
  const vendorPath = path.join(adapterDist, "vendor", "ui-core");
  rmSync(path.join(adapterDist, "vendor"), { recursive: true, force: true });
  cpSync(coreDist, vendorPath, { recursive: true });
  rewrite(adapterDist, vendorPath);
  console.log(`vendor-core: vendored ${path.relative(root, vendorPath)}`);
  return true;
}

if (!existsSync(coreDist)) {
  console.log("vendor-core: packages/ui-core/dist not present yet; skipping.");
  process.exit(0);
}

const arg = process.argv[2];
if (arg) {
  if (!vendorInto(arg)) {
    console.error(`vendor-core: ${arg}/dist not found`);
    process.exit(1);
  }
} else {
  const domains = ["image", "video", "audio"];
  const fws = ["vanilla", "react", "vue", "svelte"];
  for (const d of domains) {
    for (const fw of fws) {
      vendorInto(path.join("packages", `${d}-${fw}`));
    }
  }
}
