# @zealakit/media-image-react

零样式、无障碍的 React 图像编辑原语（`"use client"`），配合 `@zealakit/media-image` 实现裁剪框、前后对比滑块、敏感区域遮挡框与多边形遮罩。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-image`、`@zealakit/ui-engine`、`react >=18 <20`、`react-dom >=18 <20`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-image @zealakit/media-image-react @zealakit/ui-engine
```

---

## 快速开始

```tsx
"use client";

import {
  ImageCropBox,
  ImageCropHandle,
  ImageRoot,
  useImageState,
} from "@zealakit/media-image-react";

function CropReadout() {
  const state = useImageState();
  return <pre>{Math.round(state.crop.width * 100)}%</pre>;
}

export function ImageEditor({ src }: { src: string }) {
  return (
    <ImageRoot aspectRatio={1} className="relative overflow-hidden select-none">
      <img src={src} alt="预览" className="block w-full" />
      <ImageCropBox className="absolute border-2 border-white">
        <ImageCropHandle handle="nw" />
        <ImageCropHandle handle="ne" />
        <ImageCropHandle handle="sw" />
        <ImageCropHandle handle="se" />
      </ImageCropBox>
      <CropReadout />
    </ImageRoot>
  );
}
```

任意原语均支持 `asChild` 属性，将 `data-slot`、ARIA 属性与交互事件直接合并到你的自定义标签上。

---

## 导出内容与样式钩子

- **组件：** `ImageRoot`、`ImageCropBox`、`ImageCropHandle`、`ImageCompareHandle`、`ImageRedactionBox`、`ImageMaskOverlay`、`ImageMaskVertex`
- **Hooks 与核心导出：** `useImageState()`、`useImageContext()`、`probeImage`、`transformImage`、`MediaError`
- **CSS 选择器与变量：** `[data-slot="image-root"]`、`[data-slot="image-crop-box"]`、`[data-slot="image-crop-handle"][data-handle="..."]`、`[data-slot="image-compare-handle"]`、`[data-slot="image-redaction-box"]`、`[data-slot="image-mask-overlay"]`、`[data-slot="image-mask-vertex"]` 及 `--media-zoom`、`--media-pan-x`、`--media-pan-y`。

另见：[`@zealakit/media-image`](../image/README_CN.md)。
