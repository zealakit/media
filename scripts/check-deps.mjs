#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const packagesDir = path.join(root, "packages");
const CORE_NAMES = new Set([
  "@zealakit/media-image",
  "@zealakit/media-video",
  "@zealakit/media-audio",
]);

const failures = [];
const rootPkg = JSON.parse(
  readFileSync(path.join(root, "package.json"), "utf8"),
);
if (rootPkg.version !== "1.0.0-beta.1") {
  failures.push(
    `root package.json version must be 1.0.0-beta.1, got ${rootPkg.version}`,
  );
}

if (existsSync(packagesDir)) {
  for (const dirName of readdirSync(packagesDir)) {
    const pkgPath = path.join(packagesDir, dirName, "package.json");
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    if (pkg.version !== "1.0.0-beta.1") {
      failures.push(`${dirName}: version must be 1.0.0-beta.1`);
    }
    if (CORE_NAMES.has(pkg.name)) {
      if (Object.keys(pkg.dependencies ?? {}).length !== 0) {
        failures.push(`${dirName}: core dependencies must be {}`);
      }
      if (Object.keys(pkg.peerDependencies ?? {}).length !== 0) {
        failures.push(`${dirName}: core peerDependencies must be {}`);
      }
    } else if (pkg.private === false) {
      if (Object.keys(pkg.dependencies ?? {}).length !== 0) {
        failures.push(`${dirName}: public UI adapter dependencies must be {}`);
      }
      if (pkg.peerDependencies?.["@zealakit/ui-engine"] !== "^1.0.0-beta.1") {
        failures.push(
          `${dirName}: missing @zealakit/ui-engine ^1.0.0-beta.1 peerDependency`,
        );
      }
    }
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("check-deps: all dependency and version invariants passed.");
