#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const CRATE_TO_PKG = {
  "media-image-wasm": "packages/image/wasm",
  "media-image-avif-wasm": "packages/image/wasm",
  "media-video-wasm": "packages/video/wasm",
  "media-audio-wasm": "packages/audio/wasm",
};

function hasCommand(cmd) {
  const res = spawnSync(cmd, ["--version"], { stdio: "ignore" });
  return res.status === 0;
}

const hasWasmOpt = hasCommand("wasm-opt");
const installedTargets = spawnSync(
  "rustup",
  ["target", "list", "--installed"],
  {
    encoding: "utf8",
  },
);
if (
  installedTargets.status !== 0 ||
  !installedTargets.stdout.includes("wasm32-unknown-unknown")
) {
  console.error(
    "build-wasm: missing wasm32-unknown-unknown target (run: rustup target add wasm32-unknown-unknown)",
  );
  process.exit(1);
}

let builtCount = 0;
for (const [crate, destRel] of Object.entries(CRATE_TO_PKG)) {
  const crateDir = path.join(root, "crates", crate);
  if (!existsSync(path.join(crateDir, "Cargo.toml"))) {
    continue;
  }
  const build = spawnSync(
    "cargo",
    ["build", "--release", "--target", "wasm32-unknown-unknown", "-p", crate],
    { cwd: root, stdio: "inherit" },
  );
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
  const wasmFile = `${crate.replaceAll("-", "_")}.wasm`;
  const srcWasm = path.join(
    root,
    "target",
    "wasm32-unknown-unknown",
    "release",
    wasmFile,
  );
  const destDir = path.join(root, destRel);
  mkdirSync(destDir, { recursive: true });
  const destWasm = path.join(destDir, wasmFile);

  if (hasWasmOpt) {
    const opt = spawnSync(
      "wasm-opt",
      ["-Os", "--enable-simd", "-o", destWasm, srcWasm],
      { stdio: "inherit" },
    );
    if (opt.status !== 0) {
      process.exit(opt.status ?? 1);
    }
  } else {
    console.warn(
      `build-wasm: wasm-opt not found on PATH; copying ${wasmFile} without wasm-opt`,
    );
    copyFileSync(srcWasm, destWasm);
  }
  builtCount += 1;
}

console.log(`build-wasm: processed ${builtCount} crate(s).`);
