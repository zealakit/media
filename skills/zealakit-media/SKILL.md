---
name: zealakit-media
description: Process images, video, and audio locally via @zealakit/media-* Rust/Wasm cores, AI /tools, and headless UI adapters.
---

# `@zealakit/media` Usage Guide

- **Universal Cores (Zero dependencies, Server + Browser):**
  - `@zealakit/media-image` + `@zealakit/media-image/tools`
  - `@zealakit/media-video` + `@zealakit/media-video/tools` (includes `assignAudioToVideo` / `media_video_assign_audio`)
  - `@zealakit/media-audio` + `@zealakit/media-audio/tools`
- **Native Rust Crates (`crates.io`, `1.0.0-beta.1`):**
  - Umbrella crate: `zealakit-media` (`default = ["image", "video", "audio"]`, optional `avif` / `full`)
  - Domain crates: `zealakit-media-common`, `zealakit-media-image`, `zealakit-media-image-avif`, `zealakit-media-video`, `zealakit-media-audio` (enable `wasm-abi` only for Wasm builds via `pnpm build:wasm`)
- **Headless UI Adapters (`asChild` polymorphic API, zero default styles):**
  - Vanilla: `@zealakit/media-{image,video,audio}-vanilla`
  - React: `@zealakit/media-{image,video,audio}-react`
  - Vue 3: `@zealakit/media-{image,video,audio}-vue`
  - Svelte 5: `@zealakit/media-{image,video,audio}-svelte`
