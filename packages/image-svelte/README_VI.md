# @zealakit/media-image-svelte

Bộ component Svelte 5 (runes `$props()`, snippet `child`, không kèm CSS) cho trình cắt ảnh, so sánh trước/sau, khung che vùng nhạy cảm và mặt nạ đa giác của `@zealakit/media-image`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-image`, `@zealakit/ui-engine`, `svelte ^5.0.0`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-image @zealakit/media-image-svelte @zealakit/ui-engine
```

---

## Bắt đầu nhanh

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
  <img {src} alt="Xem trước" />
  <ImageCropBox>
    <ImageCropHandle handle="nw" />
    <ImageCropHandle handle="ne" />
    <ImageCropHandle handle="sw" />
    <ImageCropHandle handle="se" />
  </ImageCropBox>
</ImageRoot>
```

Dùng `asChild` kèm `{#snippet child({ props })}` để gắn trực tiếp thuộc tính lên thẻ tùy chỉnh của bạn.

---

## Thành phần xuất khẩu & CSS Slots

- `ImageRoot`, `ImageCropBox`, `ImageCropHandle`, `ImageCompareHandle`, `ImageRedactionBox`, `ImageMaskOverlay`, `ImageMaskVertex`, `getImageContext()`, `setImageContext()`
- Selectors: `[data-slot="image-*"]`.

Xem thêm: [`@zealakit/media-image`](../image/README_VI.md).
