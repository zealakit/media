# @zealakit/media-image-svelte

基于 Svelte 5 Runes（`$props()` 与 `child` snippet）的零样式图像编辑原语，配合 `@zealakit/media-image` 实现裁剪、对比、打码框与多边形遮罩。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-image`、`@zealakit/ui-engine`、`svelte ^5.0.0`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-image @zealakit/media-image-svelte @zealakit/ui-engine
```

---

## 快速开始

```svelte
<script lang="ts">
  import {
    ImageCropBox,
    ImageCropHandle,
    ImageRoot,
  } from "@zealakit/media-image-svelte";

  let { src }: { src: string } = $props();
</script>

<ImageRoot aspectRatio={1}>
  <img {src} alt="预览" />
  <ImageCropBox>
    <ImageCropHandle handle="nw" />
    <ImageCropHandle handle="ne" />
    <ImageCropHandle handle="sw" />
    <ImageCropHandle handle="se" />
  </ImageCropBox>
</ImageRoot>
```

结合 `asChild` 与 `{#snippet child({ props })}` 可将属性直接渲染到你的自定义元素。

---

## 导出组件与样式钩子

- `ImageRoot`、`ImageCropBox`、`ImageCropHandle`、`ImageCompareHandle`、`ImageRedactionBox`、`ImageMaskOverlay`、`ImageMaskVertex`、`getImageContext()`、`setImageContext()`
- CSS 选择器：`[data-slot="image-*"]`。

另见：[`@zealakit/media-image`](../image/README_CN.md)。
