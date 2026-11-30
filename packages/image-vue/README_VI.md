# @zealakit/media-image-vue

Bộ component Vue 3 thuần TypeScript (`defineComponent` + `h()`, không kèm CSS) cho trình cắt ảnh, so sánh trước/sau, khung che vùng nhạy cảm và mặt nạ đa giác của `@zealakit/media-image`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-image`, `@zealakit/ui-engine`, `vue >=3.4 <4`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-image @zealakit/media-image-vue @zealakit/ui-engine
```

---

## Bắt đầu nhanh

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
    <img :src="src" alt="Xem trước" class="block w-full" />
    <ImageCropBox class="absolute border-2 border-white">
      <ImageCropHandle handle="nw" />
      <ImageCropHandle handle="ne" />
      <ImageCropHandle handle="sw" />
      <ImageCropHandle handle="se" />
    </ImageCropBox>
  </ImageRoot>
</template>
```

Truyền `:as-child="true"` với một node con duy nhất để áp dụng trực tiếp `data-slot`, ARIA và sự kiện lên thẻ riêng của bạn.

---

## Thành phần xuất khẩu & CSS Slots

- `ImageRoot`, `ImageCropBox`, `ImageCropHandle`, `ImageCompareHandle`, `ImageRedactionBox`, `ImageMaskOverlay`, `ImageMaskVertex`, `probeImage`, `transformImage`, `MediaError`
- Selectors: `[data-slot="image-*"]` và biến `--media-zoom`, `--media-pan-x`, `--media-pan-y`.

Xem thêm: [`@zealakit/media-image`](../image/README_VI.md).
