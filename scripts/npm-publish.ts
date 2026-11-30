#!/usr/bin/env node
/**
 * Manual npm publish for @zealakit/media packages (matching starup-projects convention).
 *
 *   pnpm npm:publish:check
 *   pnpm npm:publish:image | npm:publish:video | npm:publish:audio
 *   pnpm npm:publish:all
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const ARTIFACT_DIR = path.join(PROJECT_ROOT, "artifacts");

type DomainId = "image" | "video" | "audio";
type Command = "check" | DomainId | "all";

type PackageJson = {
  readonly name?: string;
  readonly version?: string;
  readonly private?: boolean;
  readonly license?: string;
  readonly files?: readonly string[];
  readonly exports?: unknown;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly publishConfig?: {
    readonly access?: string;
  };
};

type PublicPackage = {
  readonly domain: DomainId;
  readonly dirName: string;
  readonly expectedName: string;
  readonly isCore: boolean;
};

const PUBLIC_PACKAGES: readonly PublicPackage[] = [
  {
    domain: "image",
    dirName: "image",
    expectedName: "@zealakit/media-image",
    isCore: true,
  },
  {
    domain: "image",
    dirName: "image-vanilla",
    expectedName: "@zealakit/media-image-vanilla",
    isCore: false,
  },
  {
    domain: "image",
    dirName: "image-react",
    expectedName: "@zealakit/media-image-react",
    isCore: false,
  },
  {
    domain: "image",
    dirName: "image-vue",
    expectedName: "@zealakit/media-image-vue",
    isCore: false,
  },
  {
    domain: "image",
    dirName: "image-svelte",
    expectedName: "@zealakit/media-image-svelte",
    isCore: false,
  },
  {
    domain: "video",
    dirName: "video",
    expectedName: "@zealakit/media-video",
    isCore: true,
  },
  {
    domain: "video",
    dirName: "video-vanilla",
    expectedName: "@zealakit/media-video-vanilla",
    isCore: false,
  },
  {
    domain: "video",
    dirName: "video-react",
    expectedName: "@zealakit/media-video-react",
    isCore: false,
  },
  {
    domain: "video",
    dirName: "video-vue",
    expectedName: "@zealakit/media-video-vue",
    isCore: false,
  },
  {
    domain: "video",
    dirName: "video-svelte",
    expectedName: "@zealakit/media-video-svelte",
    isCore: false,
  },
  {
    domain: "audio",
    dirName: "audio",
    expectedName: "@zealakit/media-audio",
    isCore: true,
  },
  {
    domain: "audio",
    dirName: "audio-vanilla",
    expectedName: "@zealakit/media-audio-vanilla",
    isCore: false,
  },
  {
    domain: "audio",
    dirName: "audio-react",
    expectedName: "@zealakit/media-audio-react",
    isCore: false,
  },
  {
    domain: "audio",
    dirName: "audio-vue",
    expectedName: "@zealakit/media-audio-vue",
    isCore: false,
  },
  {
    domain: "audio",
    dirName: "audio-svelte",
    expectedName: "@zealakit/media-audio-svelte",
    isCore: false,
  },
];

const VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const REQUIRED_ENTRIES = [
  "package/package.json",
  "package/README.md",
  "package/LICENSE",
  "package/dist/index.js",
  "package/dist/index.d.ts",
] as const;
const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /\/src\//,
  /\/tests\//,
  /(^|\/)node_modules\//,
  /(^|\/)\.npmrc$/,
  /(^|\/)\.env(?:\.|$)/,
  /(^|\/)pnpm-lock\.yaml$/,
  /(^|\/)\.tsbuildinfo$/,
];

function fail(message: string): never {
  console.error(`npm-publish: ${message}`);
  process.exit(1);
}

function runInherited(command: string, args: readonly string[]): void {
  const res = spawnSync(command, args, {
    cwd: PROJECT_ROOT,
    stdio: "inherit",
    env: process.env,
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

function runCapture(command: string, args: readonly string[]): string {
  const res = spawnSync(command, args, {
    cwd: PROJECT_ROOT,
    encoding: "utf8",
    env: process.env,
  });
  if (res.error) {
    fail(`could not run ${command}: ${res.error.message}`);
  }
  if (res.status !== 0) {
    fail(
      `\`${command} ${args.join(" ")}\` failed (${res.status ?? 1}): ${res.stderr || res.stdout}`,
    );
  }
  return res.stdout;
}

function parseCommand(argv: readonly string[]): {
  readonly command: Command;
  readonly tagOverride: string | undefined;
} {
  let command: Command | undefined;
  let tagOverride: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (
      arg === "check" ||
      arg === "image" ||
      arg === "video" ||
      arg === "audio" ||
      arg === "all"
    ) {
      command = arg;
    } else if (arg === "--tag") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        fail("--tag requires a value (for example `--tag beta`).");
      }
      tagOverride = next;
      i += 1;
    } else if (arg === "-h" || arg === "--help") {
      console.log(`Usage:
  pnpm npm:publish:check
  pnpm npm:publish:image [--tag <tag>]
  pnpm npm:publish:video [--tag <tag>]
  pnpm npm:publish:audio [--tag <tag>]
  pnpm npm:publish:all [--tag <tag>]`);
      process.exit(0);
    } else {
      fail(`unknown argument "${arg}".`);
    }
  }

  if (!command) {
    fail("missing command. Pass check, image, video, audio, or all.");
  }
  return { command, tagOverride };
}

function readManifest(dirName: string): PackageJson {
  const pkgPath = path.join(PROJECT_ROOT, "packages", dirName, "package.json");
  return JSON.parse(fs.readFileSync(pkgPath, "utf8")) as PackageJson;
}

function validateTargets(targets: readonly PublicPackage[]): void {
  for (const target of targets) {
    const m = readManifest(target.dirName);
    if (m.name !== target.expectedName) {
      fail(
        `packages/${target.dirName}: expected name "${target.expectedName}", got "${m.name ?? ""}".`,
      );
    }
    if (m.private === true) {
      fail(`packages/${target.dirName}: cannot publish with private: true.`);
    }
    if (!m.version || !VERSION_RE.test(m.version)) {
      fail(`packages/${target.dirName}: invalid version "${m.version ?? ""}".`);
    }
    if (!m.files?.length || !m.exports) {
      fail(`packages/${target.dirName}: must define both files and exports.`);
    }
    if (m.publishConfig?.access !== "public") {
      fail(
        `packages/${target.dirName}: publishConfig.access must be "public".`,
      );
    }
    if (target.isCore) {
      if (
        Object.keys(m.dependencies ?? {}).length !== 0 ||
        Object.keys(m.peerDependencies ?? {}).length !== 0
      ) {
        fail(
          `packages/${target.dirName}: core dependencies/peerDependencies must be {}.`,
        );
      }
    } else if (
      m.peerDependencies?.["@zealakit/ui-engine"] !== "^1.0.0-beta.1"
    ) {
      fail(
        `packages/${target.dirName}: missing @zealakit/ui-engine ^1.0.0-beta.1 peerDependency.`,
      );
    }
  }
}

function tarballPathFor(pkgName: string, version: string): string {
  const slug = pkgName.replace(/^@/, "").replaceAll("/", "-");
  return path.join(ARTIFACT_DIR, `${slug}-${version}.tgz`);
}

function inspectTarball(pkg: PublicPackage, tarball: string): void {
  if (!fs.existsSync(tarball)) {
    fail(`missing packed tarball: ${tarball}`);
  }
  const entries = runCapture("tar", ["-tzf", tarball])
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (const req of REQUIRED_ENTRIES) {
    if (!entries.includes(req)) {
      fail(`${pkg.expectedName} tarball missing required entry "${req}".`);
    }
  }
  if (
    pkg.isCore &&
    !entries.some((e) => e.startsWith("package/wasm/") && e.endsWith(".wasm"))
  ) {
    fail(
      `${pkg.expectedName} tarball missing .wasm binary under package/wasm/.`,
    );
  }
  for (const entry of entries) {
    for (const bad of FORBIDDEN_PATTERNS) {
      if (bad.test(entry)) {
        fail(
          `${pkg.expectedName} tarball contains forbidden entry "${entry}".`,
        );
      }
    }
  }
}

function checkNpmAuth(): string {
  const res = spawnSync("npm", ["whoami"], {
    cwd: PROJECT_ROOT,
    encoding: "utf8",
  });
  if (res.status !== 0) {
    fail(
      "not authenticated with npm (`npm whoami` failed). Run `npm login` first.",
    );
  }
  return res.stdout.trim();
}

function checkNotAlreadyPublished(targets: readonly PublicPackage[]): void {
  for (const pkg of targets) {
    const m = readManifest(pkg.dirName);
    const version = m.version ?? "";
    const view = spawnSync(
      "npm",
      ["view", `${pkg.expectedName}@${version}`, "version"],
      {
        cwd: PROJECT_ROOT,
        encoding: "utf8",
      },
    );
    if (view.status === 0 && view.stdout.trim() === version) {
      fail(`${pkg.expectedName}@${version} is already published on npm.`);
    }
  }
}

function main(): void {
  const { command, tagOverride } = parseCommand(process.argv.slice(2));
  const targets =
    command === "check" || command === "all"
      ? PUBLIC_PACKAGES
      : PUBLIC_PACKAGES.filter((p) => p.domain === command);

  validateTargets(targets);

  if (command !== "check") {
    const user = checkNpmAuth();
    console.log(`npm-publish: authenticated as ${user}`);
    checkNotAlreadyPublished(targets);
  }

  console.log("npm-publish: running pnpm check and pnpm pack:packages...");
  runInherited("pnpm", ["check"]);
  runInherited("pnpm", ["pack:packages"]);

  const tarballs = new Map<
    string,
    { readonly tarball: string; readonly version: string }
  >();
  for (const pkg of targets) {
    const m = readManifest(pkg.dirName);
    const version = m.version ?? "";
    const tarball = tarballPathFor(pkg.expectedName, version);
    inspectTarball(pkg, tarball);
    tarballs.set(pkg.expectedName, { tarball, version });
  }

  if (command === "check") {
    console.log(
      `\nnpm-publish: preflight passed for ${targets.length} package(s). Nothing was published.`,
    );
    return;
  }

  const published: string[] = [];
  for (const pkg of targets) {
    const info = tarballs.get(pkg.expectedName);
    if (!info) {
      fail(`missing tarball metadata for ${pkg.expectedName}`);
    }
    const distTag =
      tagOverride ?? (info.version.includes("-") ? "beta" : undefined);
    const args = [
      "publish",
      info.tarball,
      "--access",
      "public",
      ...(distTag ? ["--tag", distTag] : []),
    ];
    console.log(
      `\n=== Publishing ${pkg.expectedName}@${info.version}${distTag ? ` (--tag ${distTag})` : ""} ===`,
    );
    try {
      runInherited("npm", args);
      published.push(`${pkg.expectedName}@${info.version}`);
    } catch (err) {
      console.error("\n=== npm publish summary (partial failure) ===");
      console.error(`Published: ${published.join(", ") || "(none)"}`);
      console.error(`Failed: ${pkg.expectedName}@${info.version}`);
      throw err;
    }
  }

  console.log("\n=== npm publish summary ===");
  console.log(`Published (${published.length}): ${published.join(", ")}`);
}

main();
