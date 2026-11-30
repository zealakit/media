#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const WASM_TARGETS = [
  {
    crate: "zealakit-media-image",
    dir: "crates/media-image-wasm",
    dest: "packages/image/wasm/media_image_wasm.wasm",
  },
  {
    crate: "zealakit-media-image-avif",
    dir: "crates/media-image-avif-wasm",
    dest: "packages/image/wasm/media_image_avif_wasm.wasm",
  },
  {
    crate: "zealakit-media-image-svg",
    dir: "crates/media-image-svg-wasm",
    dest: "packages/image/wasm/media_image_svg_wasm.wasm",
  },
  {
    crate: "zealakit-media-video",
    dir: "crates/media-video-wasm",
    dest: "packages/video/wasm/media_video_wasm.wasm",
  },
  {
    crate: "zealakit-media-audio",
    dir: "crates/media-audio-wasm",
    dest: "packages/audio/wasm/media_audio_wasm.wasm",
  },
];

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
for (const target of WASM_TARGETS) {
  const crateDir = path.join(root, target.dir);
  if (!existsSync(path.join(crateDir, "Cargo.toml"))) {
    continue;
  }
  const build = spawnSync(
    "cargo",
    [
      "build",
      "--release",
      "--target",
      "wasm32-unknown-unknown",
      "-p",
      target.crate,
      "--features",
      "wasm-abi",
    ],
    { cwd: root, stdio: "inherit" },
  );
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
  const wasmFile = `${target.crate.replaceAll("-", "_")}.wasm`;
  const srcWasm = path.join(
    root,
    "target",
    "wasm32-unknown-unknown",
    "release",
    wasmFile,
  );
  const destWasm = path.join(root, target.dest);
  mkdirSync(path.dirname(destWasm), { recursive: true });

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
      `build-wasm: wasm-opt not found on PATH; copying ${path.basename(destWasm)} without wasm-opt`,
    );
    copyFileSync(srcWasm, destWasm);
  }
  builtCount += 1;
}

console.log(`build-wasm: processed ${builtCount} crate(s).`);
