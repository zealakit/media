# @zealakit/media-image

[English](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md) · [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.vi-VN.md) · [中文](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.zh-CN.md) · [Русский](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ru-RU.md) · [Español](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.es-ES.md) · [日本語](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.ja-JP.md) · [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.lo-LA.md) · [Français](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.fr-FR.md) · [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.de-DE.md)

Zero-dependency Rust + WebAssembly image processing core for browsers, Node.js, Workers, and AI agents.

Status: **`1.0.0-beta.3` — beta pre-release; APIs may change until `1.0.0`.**

> **Note**
> `@zealakit/media-image` has `"dependencies": {}` and `"peerDependencies": {}`. It supports JPEG, PNG, WebP (read/write), AVIF (encode via lazy sidecar), and static SVG 1.1 rasterization via a sandboxed lazy sidecar.

## Quick Install & Usage

```bash
npm install @zealakit/media-image
```

```ts
import { optimizeImageForAi, probeImage } from "@zealakit/media-image";

const meta = await probeImage(input);
const aiImg = await optimizeImageForAi(input, { preset: "vision-high" });
```

---

### 👉 [Read full documentation](https://github.com/zealakit/media/blob/main/docs/packages/image/overview.en-US.md)

---

## License

MIT. See [LICENSE](https://github.com/zealakit/media/blob/main/LICENSE).
