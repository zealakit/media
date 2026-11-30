# @zealakit/media-image-vue

纯 TypeScript 编写的零样式 Vue 3 图像编辑原语（`defineComponent` + `h()`），配合 `@zealakit/media-image` 实现裁剪、对比、打码框与多边形遮罩交互。

- **版本：** `1.0.0-beta.1`
- **Peer 依赖：** `@zealakit/media-image`、`@zealakit/ui-engine`、`vue >=3.4 <4`
- **协议：** MIT (`nqhed - Huy Ed. Nguyen`)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md)

---

## 安装

```bash
npm install @zealakit/media-image @zealakit/media-image-vue @zealakit/ui-engine
```

---

## 快速开始

```vue
<script setup lang="ts">
import {
  ImageCropBox,
  ImageCropHandle,
  ImageRoot,
} from "@zealakit/media-image-vue";

defineProps<{ src: string }>();
</script>

<template>
  <ImageRoot :aspect-ratio="1" class="relative overflow-hidden select-none">
    <img :src="src" alt="预览" class="block w-full" />
    <ImageCropBox class="absolute border-2 border-white">
      <ImageCropHandle handle="nw" />
      <ImageCropHandle handle="ne" />
      <ImageCropHandle handle="sw" />
      <ImageCropHandle handle="se" />
    </ImageCropBox>
  </ImageRoot>
</template>
```

传入 `:as-child="true"` 并提供单个子节点，即可把 `data-slot`、ARIA 属性与交互事件绑定到你的自定义元素。

---

## 导出组件与样式钩子

- `ImageRoot`、`ImageCropBox`、`ImageCropHandle`、`ImageCompareHandle`、`ImageRedactionBox`、`ImageMaskOverlay`、`ImageMaskVertex`、`probeImage`、`transformImage`、`MediaError`
- CSS 选择器：`[data-slot="image-*"]` 与 `--media-zoom`、`--media-pan-x`、`--media-pan-y`。

另见：[`@zealakit/media-image`](../image/README_CN.md)。
