# `@zealakit/media` Repository Guide

Standalone monorepo (`github.com/zealakit/media`) for `@zealakit/media-{image,video,audio}` and `zealakit-media*` Rust crates.

- **Specs & Plans:** Normative specs live in `../_spec/media-spec.md`; sequential execution plans live in `../_plan/README.md`.
- **Version Freeze (`D23`):** All `package.json` manifests and `Cargo.toml` `[workspace.package]` stay pinned at `"version": "1.0.0-beta.3"`. Never bump versions, tag, or publish, except my approvement.
- **Branch & Commit Hygiene (`D18`):** Work strictly on `feat/media-mvp` (never `main`, `develop`, `staging`, or detached `HEAD`). Commit single-subject conventional messages (`<= 72` chars) with zero co-author or AI attribution trailers.
- **Universal Cores (`[MD-TOP-01]`):** `packages/image`, `packages/video`, and `packages/audio` keep `"dependencies": {}`, `"peerDependencies": {}`, zero DOM globals, and zero cross-core imports.
- **Toolchain & Code Rules:** Use `oxlint@1.94.0` + `oxfmt@0.79.0` and `node:test` against built `dist/`, strict `type` aliases only (zero `interface`, zero `any`, zero `!` in `src/**`), strict `kebab-case` file/folder names (`X30`), raw single-threaded `+simd128` Wasm ABI, zero sibling Zealakit component references (`X36`), and zero unsafe HTML/style/eval sinks (`NS3`).
- **Docs & 9-Locale Standard:** Root `README.md` symlinks to `README.md`; 9-locale overviews live in `docs/overview/overview.<locale>.md` and `docs/packages/<pkg>/overview.<locale>.md`, while `packages/<pkg>/README.md` stays a concise real English npm card (`pnpm readme:check`, `.oxfmtrc.json` `"proseWrap": "never"`).
