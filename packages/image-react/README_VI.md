# @zealakit/media-image-react

Bộ component React headless (`"use client"`) không kèm CSS để xây dựng trình cắt ảnh, so sánh trước/sau, khung che vùng nhạy cảm và mặt nạ đa giác cho `@zealakit/media-image`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-image`, `@zealakit/ui-engine`, `react >=18 <20`, `react-dom >=18 <20`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-image @zealakit/media-image-react @zealakit/ui-engine
```

---

## Bắt đầu nhanh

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
      <img src={src} alt="Xem trước" className="block w-full" />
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

Dùng `asChild` trên bất kỳ component nào để truyền thẳng `data-slot`, ARIA và sự kiện kéo thả vào phần tử riêng của bạn.

---

## Thành phần xuất khẩu & Tạo kiểu

- **Components:** `ImageRoot`, `ImageCropBox`, `ImageCropHandle`, `ImageCompareHandle`, `ImageRedactionBox`, `ImageMaskOverlay`, `ImageMaskVertex`
- **Hooks & helpers:** `useImageState()`, `useImageContext()`, `probeImage`, `transformImage`, `MediaError`
- **Thuộc tính CSS / selector:** `[data-slot="image-root"]`, `[data-slot="image-crop-box"]`, `[data-slot="image-crop-handle"][data-handle="..."]`, `[data-slot="image-compare-handle"]`, `[data-slot="image-redaction-box"]`, `[data-slot="image-mask-overlay"]`, `[data-slot="image-mask-vertex"]` cùng các biến `--media-zoom`, `--media-pan-x`, `--media-pan-y`.

Xem thêm: [`@zealakit/media-image`](../image/README_VI.md).
