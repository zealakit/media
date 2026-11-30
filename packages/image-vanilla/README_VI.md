# @zealakit/media-image-vanilla

Bộ điều khiển DOM thuần (không cần framework) cho `@zealakit/media-image`. Tự động gắn kéo thả chuột, phím tắt cắt/so sánh ảnh, thuộc tính ARIA lên các thẻ HTML có `data-slot` và dọn dẹp gọn gàng qua `.destroy()`.

- **Phiên bản:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-image`, `@zealakit/ui-engine`
- **Giấy phép:** MIT (`nqhed - Huy Ed. Nguyen`)

Đọc bằng [English](./README.md) | [中文](./README_CN.md)

---

## Cài đặt

```bash
npm install @zealakit/media-image @zealakit/media-image-vanilla @zealakit/ui-engine
```

---

## Bắt đầu nhanh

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

// Gọi khi gỡ bỏ component:
detachMask();
studio.destroy();
```

Các hàm chính: `createImageStudio`, `attachImageRedactionBox`, `attachImageMaskOverlay`.

Xem thêm: [`@zealakit/media-image`](../image/README_VI.md).
