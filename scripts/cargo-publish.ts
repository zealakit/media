#!/usr/bin/env node
/**
 * Manual crates.io publish for zealakit-media Rust crates in dependency order.
 *
 *   pnpm cargo:publish:check
 *   pnpm cargo:publish:all [--allow-dirty] [--dry-run]
 *   node --strip-types scripts/cargo-publish.ts <check|common|image|avif|video|audio|umbrella|all>
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

type CrateId =
  | "common"
  | "image"
  | "avif"
  | "svg"
  | "video"
  | "audio"
  | "umbrella";
type Command = "check" | CrateId | "all";

type CrateMeta = {
  readonly id: CrateId;
  readonly name: string;
  readonly dir: string;
  readonly waitAfterPublishMs: number;
};

// Dependency order: common must hit crates.io index before downstream crates publish.
const CRATES: readonly CrateMeta[] = [
  {
    id: "common",
    name: "zealakit-media-common",
    dir: "crates/media-common",
    waitAfterPublishMs: 15_000,
  },
  {
    id: "image",
    name: "zealakit-media-image",
    dir: "crates/media-image-wasm",
    waitAfterPublishMs: 0,
  },
  {
    id: "avif",
    name: "zealakit-media-image-avif",
    dir: "crates/media-image-avif-wasm",
    waitAfterPublishMs: 0,
  },
  {
    id: "svg",
    name: "zealakit-media-image-svg",
    dir: "crates/media-image-svg-wasm",
    waitAfterPublishMs: 0,
  },
  {
    id: "video",
    name: "zealakit-media-video",
    dir: "crates/media-video-wasm",
    waitAfterPublishMs: 0,
  },
  {
    id: "audio",
    name: "zealakit-media-audio",
    dir: "crates/media-audio-wasm",
    waitAfterPublishMs: 15_000,
  },
  {
    id: "umbrella",
    name: "zealakit-media",
    dir: "crates/zealakit-media",
    waitAfterPublishMs: 0,
  },
];

function fail(message: string): never {
  console.error(`cargo-publish: ${message}`);
  process.exit(1);
}

function runInherited(
  command: string,
  args: readonly string[],
  env?: NodeJS.ProcessEnv,
): void {
  const res = spawnSync(command, args, {
    cwd: PROJECT_ROOT,
    stdio: "inherit",
    env: env ?? process.env,
  });
  if (res.error) {
    fail(`could not run ${command}: ${res.error.message}`);
  }
  if (res.status !== 0) {
    fail(
      `\`${command} ${args.join(" ")}\` failed with exit code ${res.status ?? 1}.`,
    );
  }
}

function sleepMs(ms: number): void {
  if (ms <= 0) return;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function parseArgs(argv: readonly string[]): {
  readonly command: Command;
  readonly allowDirty: boolean;
  readonly dryRun: boolean;
} {
  let command: Command | undefined;
  let allowDirty = false;
  let dryRun = false;

  for (const arg of argv) {
    if (
      arg === "check" ||
      arg === "common" ||
      arg === "image" ||
      arg === "avif" ||
      arg === "video" ||
      arg === "audio" ||
      arg === "umbrella" ||
      arg === "all"
    ) {
      command = arg;
    } else if (arg === "--allow-dirty") {
      allowDirty = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "-h" || arg === "--help") {
      console.log(`Usage:
  pnpm cargo:publish:check
  pnpm cargo:publish:all [--allow-dirty] [--dry-run]
  node --strip-types scripts/cargo-publish.ts <check|common|image|avif|video|audio|umbrella|all>`);
      process.exit(0);
    } else {
      fail(`unknown argument "${arg}".`);
    }
  }

  if (!command) {
    fail(
      "missing command. Pass check, common, image, avif, video, audio, umbrella, or all.",
    );
  }
  return { command, allowDirty, dryRun };
}

function hasCargoCredentials(): boolean {
  if (process.env["CARGO_REGISTRY_TOKEN"]) {
    return true;
  }
  const cargoHome =
    process.env["CARGO_HOME"] ?? path.join(os.homedir(), ".cargo");
  return (
    fs.existsSync(path.join(cargoHome, "credentials.toml")) ||
    fs.existsSync(path.join(cargoHome, "credentials"))
  );
}

function runCargoPreflight(): void {
  console.log(
    "cargo-publish: running workspace tests, clippy, rustdoc, and cargo:check...",
  );
  runInherited("cargo", ["test", "--workspace"]);
  runInherited("cargo", ["test", "--workspace", "--all-features"]);
  runInherited("cargo", [
    "clippy",
    "--workspace",
    "--all-targets",
    "--",
    "-D",
    "warnings",
  ]);
  runInherited("cargo", [
    "clippy",
    "--workspace",
    "--all-targets",
    "--all-features",
    "--",
    "-D",
    "warnings",
  ]);
  runInherited("cargo", ["doc", "--workspace", "--no-deps"], {
    ...process.env,
    RUSTDOCFLAGS: "-D warnings",
  });
  runInherited("node", ["scripts/check-cargo-publish.mjs"]);
}

function publishCrateWithRetry(
  crate: CrateMeta,
  allowDirty: boolean,
  dryRun: boolean,
): void {
  const baseArgs = [
    "publish",
    "-p",
    crate.name,
    ...(allowDirty ? ["--allow-dirty"] : []),
    ...(dryRun ? ["--dry-run"] : []),
  ];

  const maxAttempts = crate.id === "common" ? 1 : 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const res = spawnSync("cargo", baseArgs, {
      cwd: PROJECT_ROOT,
      stdio: "inherit",
    });
    if (res.status === 0) {
      return;
    }
    if (attempt < maxAttempts) {
      console.warn(
        `cargo-publish: ${crate.name} attempt ${attempt}/${maxAttempts} failed; waiting 15s for crates.io index propagation...`,
      );
      sleepMs(15_000);
    } else {
      fail(
        `cargo publish failed for ${crate.name} after ${maxAttempts} attempt(s).`,
      );
    }
  }
}

function main(): void {
  const { command, allowDirty, dryRun } = parseArgs(process.argv.slice(2));
  runCargoPreflight();

  if (command === "check") {
    console.log(
      `\ncargo-publish: preflight passed for ${CRATES.length} crate(s). Publish order: ${CRATES.map((c) => c.name).join(" -> ")}`,
    );
    return;
  }

  if (!dryRun && !hasCargoCredentials()) {
    fail(
      "missing crates.io credentials. Run `cargo login` or set CARGO_REGISTRY_TOKEN first.",
    );
  }

  if (!allowDirty) {
    const status = spawnSync("git", ["status", "--porcelain"], {
      cwd: PROJECT_ROOT,
      encoding: "utf8",
    });
    if (status.status === 0 && status.stdout.trim().length > 0) {
      fail(
        "git working tree is dirty. Commit changes first or pass --allow-dirty.",
      );
    }
  }

  const targets =
    command === "all" ? CRATES : CRATES.filter((c) => c.id === command);

  const published: string[] = [];
  for (let i = 0; i < targets.length; i += 1) {
    const crate = targets[i];
    if (!crate) continue;
    console.log(
      `\n=== ${dryRun ? "Dry-run" : "Publishing"} crate ${crate.name} (${crate.dir}) ===`,
    );
    try {
      publishCrateWithRetry(crate, allowDirty, dryRun);
      published.push(crate.name);
    } catch (err) {
      console.error("\n=== crates.io publish summary (partial failure) ===");
      console.error(`Published: ${published.join(", ") || "(none)"}`);
      console.error(`Failed: ${crate.name}`);
      throw err;
    }
    if (!dryRun && i < targets.length - 1 && crate.waitAfterPublishMs > 0) {
      console.log(
        `cargo-publish: waiting ${crate.waitAfterPublishMs / 1000}s for crates.io index propagation...`,
      );
      sleepMs(crate.waitAfterPublishMs);
    }
  }

  console.log("\n=== crates.io publish summary ===");
  console.log(
    `${dryRun ? "Dry-run verified" : "Published"} (${published.length}): ${published.join(", ")}`,
  );
}

main();
