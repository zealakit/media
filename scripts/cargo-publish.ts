#!/usr/bin/env node
/**
 * Manual crates.io publish for zealakit-media Rust crates in dependency order.
 *
 *   pnpm cargo:publish:check
 *   pnpm cargo:publish:all [--allow-dirty] [--dry-run]
 *   node --strip-types scripts/cargo-publish.ts <check|common|image|avif|svg|video|audio|umbrella|all>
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
      arg === "svg" ||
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
  node --strip-types scripts/cargo-publish.ts <check|common|image|avif|svg|video|audio|umbrella|all>`);
      process.exit(0);
    } else {
      fail(`unknown argument "${arg}".`);
    }
  }

  if (!command) {
    fail(
      "missing command. Pass check, common, image, avif, svg, video, audio, umbrella, or all.",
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

function parseRateLimitWaitMs(output: string): number | null {
  if (!/status 429|Too Many Requests/i.test(output)) {
    return null;
  }
  const match = output.match(
    /try again after\s+([A-Za-z]{3},\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT)/i,
  );
  if (match?.[1]) {
    const targetMs = Date.parse(match[1]);
    if (!Number.isNaN(targetMs)) {
      return Math.min(
        20 * 60_000,
        Math.max(15_000, targetMs - Date.now() + 2_000),
      );
    }
  }
  return 60_000;
}

function publishCrateWithRetry(
  crate: CrateMeta,
  allowDirty: boolean,
  dryRun: boolean,
): "published" | "skipped" {
  const baseArgs = [
    "publish",
    "-p",
    crate.name,
    ...(allowDirty ? ["--allow-dirty"] : []),
    ...(dryRun ? ["--dry-run"] : []),
  ];

  const maxAttempts = crate.id === "common" ? 2 : 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const res = spawnSync("cargo", baseArgs, {
      cwd: PROJECT_ROOT,
      encoding: "utf8",
      stdio: ["inherit", "pipe", "pipe"],
    });
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);

    if (res.status === 0) {
      return "published";
    }

    const combined = `${res.stdout ?? ""}\n${res.stderr ?? ""}`;
    if (
      !dryRun &&
      /already exists on crates\.io index|already uploaded/i.test(combined)
    ) {
      console.log(
        `cargo-publish: ${crate.name} is already published on crates.io; skipping.`,
      );
      return "skipped";
    }

    if (attempt < maxAttempts) {
      const rateLimitWaitMs = !dryRun ? parseRateLimitWaitMs(combined) : null;
      const waitMs = rateLimitWaitMs ?? 15_000;
      console.warn(
        rateLimitWaitMs !== null
          ? `cargo-publish: ${crate.name} hit crates.io rate limit (attempt ${attempt}/${maxAttempts}); waiting ${Math.ceil(waitMs / 1000)}s...`
          : `cargo-publish: ${crate.name} attempt ${attempt}/${maxAttempts} failed; waiting 15s for crates.io index propagation...`,
      );
      sleepMs(waitMs);
    } else {
      throw new Error(
        `cargo publish failed for ${crate.name} after ${maxAttempts} attempt(s).`,
      );
    }
  }
  return "published";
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
  const skipped: string[] = [];
  for (let i = 0; i < targets.length; i += 1) {
    const crate = targets[i];
    if (!crate) continue;
    console.log(
      `\n=== ${dryRun ? "Dry-run" : "Publishing"} crate ${crate.name} (${crate.dir}) ===`,
    );
    let outcome: "published" | "skipped";
    try {
      outcome = publishCrateWithRetry(crate, allowDirty, dryRun);
      if (outcome === "skipped") {
        skipped.push(crate.name);
      } else {
        published.push(crate.name);
      }
    } catch (err) {
      console.error("\n=== crates.io publish summary (partial failure) ===");
      console.error(`Published: ${published.join(", ") || "(none)"}`);
      console.error(
        `Skipped (already published): ${skipped.join(", ") || "(none)"}`,
      );
      console.error(`Failed: ${crate.name}`);
      fail(err instanceof Error ? err.message : String(err));
    }
    if (
      !dryRun &&
      outcome === "published" &&
      i < targets.length - 1 &&
      crate.waitAfterPublishMs > 0
    ) {
      console.log(
        `cargo-publish: waiting ${crate.waitAfterPublishMs / 1000}s for crates.io index propagation...`,
      );
      sleepMs(crate.waitAfterPublishMs);
    }
  }

  console.log("\n=== crates.io publish summary ===");
  console.log(
    `${dryRun ? "Dry-run verified" : "Published"} (${published.length}): ${published.join(", ") || "(none)"}`,
  );
  if (skipped.length > 0) {
    console.log(`Skipped (${skipped.length}): ${skipped.join(", ")}`);
  }
}

main();
