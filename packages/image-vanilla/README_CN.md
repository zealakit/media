# @zealakit/media-image-vanilla

面向原生 DOM（不依赖任何前端框架）的 `@zealakit/media-image` 控制器。自动为带有 `data-slot` 的 HTML 元素绑定拖拽、键盘快捷键与 ARIA 属性，并通过 `.destroy()` 清理资源。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-image`、`@zealakit/ui-engine`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-image @zealakit/media-image-vanilla @zealakit/ui-engine
```

---

## 快速开始

```ts
import {
  attachImageMaskOverlay,
  createImageStudio,
} from "@zealakit/media-image-vanilla";

const root = document.getElementById("studio")!;
const studio = createImageStudio(root, { aspectRatio: 1 });
const detachMask = attachImageMaskOverlay(root, studio.controller);

await studio.setSource(fileBlob);
const result = await studio.exportImage({ format: "webp", quality: 85 });

// 卸载时清理监听：
detachMask();
studio.destroy();
```

主要导出：`createImageStudio`、`attachImageRedactionBox`、`attachImageMaskOverlay`。

另见：[`@zealakit/media-image`](../image/README_CN.md)。
