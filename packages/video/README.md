# @zealakit/media-video

Zero-dependency Rust + WebAssembly video inspection, keyframe/accurate trimming, multi-segment splicing, frame extraction, contact sheets, subtitles, and GIF/Animated WebP export.

Status: **`1.0.0-beta.3` — beta pre-release; APIs may change until `1.0.0`.**

> **Note**
> `@zealakit/media-video` has `"dependencies": {}` and `"peerDependencies": {}`. It supports MP4/MOV/WebM/MKV probe, lossless MP4/MOV container edits, subtitle parsing/remapping, and WebCodecs or custom `VideoCodecAdapter` pixel decoding.

## Install

```bash
npm install @zealakit/media-video
```

## Quick Start

```ts
import { probeVideo, trimVideo } from "@zealakit/media-video";

const info = await probeVideo(mp4);
const trimmed = await trimVideo(mp4, { startMs: 5_000, endMs: 15_000, mode: "keyframe" });
```

## Documentation

- **Full Overview:**
  - [English](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.en-US.md)
  - [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.vi-VN.md)
  - [中文](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.zh-CN.md)
  - [Русский](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ru-RU.md)
  - [Español](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.es-ES.md)
  - [日本語](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.ja-JP.md)
  - [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.lo-LA.md)
  - [Français](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.fr-FR.md)
  - [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/video/overview.de-DE.md)
- **Monorepo Docs:** [Root Overview](https://github.com/zealakit/media/blob/main/README.md)

## License

MIT
