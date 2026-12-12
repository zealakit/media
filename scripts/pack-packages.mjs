#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const expectedVersion = JSON.parse(
  readFileSync(path.join(root, "package.json"), "utf8"),
).version;
const output = path.join(root, "artifacts");
const packagesDir = path.join(root, "packages");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

const publicPackages = [];
if (existsSync(packagesDir)) {
  for (const name of readdirSync(packagesDir)) {
    const manifestPath = path.join(packagesDir, name, "package.json");
    if (!existsSync(manifestPath)) continue;
    const pkg = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (pkg.private === false) {
      publicPackages.push({
        name: pkg.name,
        dir: path.join(packagesDir, name),
      });
    }
  }
}

for (const pkg of publicPackages) {
  const res = spawnSync(
    "pnpm",
    ["--filter", pkg.name, "pack", "--pack-destination", output],
    { cwd: root, stdio: "inherit" },
  );
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

for (const file of readdirSync(output).filter((n) => n.endsWith(".tgz"))) {
  const tarball = path.join(output, file);
  const staging = await mkdtemp(path.join(os.tmpdir(), "media-pack-"));
  try {
    const extracted = spawnSync("tar", ["-xzf", tarball, "-C", staging], {
      cwd: root,
    });
    if (extracted.status !== 0) {
      throw new Error(`Could not extract ${file}`);
    }
    const manifestPath = path.join(staging, "package", "package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (manifest.version !== expectedVersion) {
      throw new Error(
        `Version drift in ${file}: ${manifest.version} (expected ${expectedVersion})`,
      );
    }
    delete manifest.devDependencies;
    const raw = JSON.stringify(manifest);
    if (raw.includes("link:")) {
      throw new Error(`Internal link dependency leaked in ${file}`);
    }
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    await rm(tarball);
    const packed = spawnSync(
      "npm",
      [
        "pack",
        path.join(staging, "package"),
        "--ignore-scripts",
        "--pack-destination",
        output,
      ],
      { cwd: root, encoding: "utf8" },
    );
    if (packed.status !== 0) {
      throw new Error(`Could not repack ${file}: ${packed.stderr}`);
    }
    const packedName = packed.stdout.trim().split("\n").pop();
    if (packedName !== path.basename(file)) {
      throw new Error(
        `Repacked name mismatch: expected ${file}, got ${packedName}`,
      );
    }
    console.log(`pack-packages: verified ${file}`);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

console.log(
  `pack-packages: packed ${publicPackages.length} package(s) into artifacts/.`,
);
