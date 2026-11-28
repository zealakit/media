# `@zealakit/media` Repository Guide

Standalone monorepo (`github.com/zealakit/media`) for `@zealakit/media-{image,video,audio}` and `@zealakit/media-*-{vanilla,react,vue,svelte}`.

- **Specs & Plans:** Normative specs live in `../_spec/media-spec.md`; sequential execution plans live in `../_plan/README.md`.
- **Version Freeze (`D23`):** All `package.json` manifests and `Cargo.toml` `[workspace.package]` stay pinned at `"version": "1.0.0-beta.1"`. Never bump versions, tag, or publish.
- **Branch & Commit Hygiene (`D18`):** Work strictly on `feat/media-mvp` (never `main`, `develop`, `staging`, or detached `HEAD`). Commit single-subject conventional messages (`<= 72` chars) with zero co-author or AI attribution trailers.
- **Universal Cores (`[MD-TOP-01]`):** `packages/image`, `packages/video`, and `packages/audio` keep `"dependencies": {}`, `"peerDependencies": {}`, zero DOM globals, and zero cross-core imports.
- **UI Engine & `X36` Isolation (`[MD-TOP-04]`, `[MD-TOP-05]`):** UI adapters import ONLY from the 8 verified `@zealakit/ui-engine` public entry points (`.`, `./pointer`, `./keyboard`, `./position`, `./floating`, `./presence`, `./drag`, `./clipboard`), linked locally via `link:../../../starup-projects/ui-engine` (root) and `link:../../../../../starup-projects/ui-engine` (`packages/*`), with zero sibling Zealakit component references.
- **Toolchain & Code Rules:** Use `oxlint@1.94.0` + `oxfmt@0.79.0`, `node:test` + `happy-dom@^21.0.4`, strict `type` aliases only (zero `interface`, zero `any`, zero `!` in `src/**`), strict `kebab-case` file/folder names (`X30`), `asChild` only (pure `.ts` Vue, `svelte-package` for Svelte), raw single-threaded `+simd128` Wasm ABI, and zero unsafe HTML/style/eval sinks (`NS3`).
