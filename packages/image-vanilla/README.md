# @zealakit/media-image-vanilla

Framework-free DOM controller and helpers for `@zealakit/media-image`. Enhances plain HTML `data-slot` elements with pointer dragging, keyboard crop/compare shortcuts, ARIA roles, and clean teardown via `.destroy()`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-image`, `@zealakit/ui-engine`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-image @zealakit/media-image-vanilla @zealakit/ui-engine
```

---

## Quick Start

```html
<div id="studio">
  <img src="photo.jpg" alt="Preview" />
  <div data-slot="image-crop-box">
    <button data-slot="image-crop-handle" data-handle="nw" aria-label="NW"></button>
    <button data-slot="image-crop-handle" data-handle="se" aria-label="SE"></button>
  </div>
</div>
```

```ts
import {
  attachImageMaskOverlay,
  attachImageRedactionBox,
  createImageStudio,
} from "@zealakit/media-image-vanilla";

const root = document.getElementById("studio")!;
const studio = createImageStudio(root, { aspectRatio: 1 });

// Optional overlays:
const detachMask = attachImageMaskOverlay(root, studio.controller);

// Load a File/Blob and export processed bytes:
await studio.setSource(fileBlob);
const result = await studio.exportImage({ format: "webp", quality: 85 });

// Clean up listeners when unmounting:
detachMask();
studio.destroy();
```

---

## Exports

- `createImageStudio(root, options?)` -> `{ controller, setSource, exportImage, destroy }`
- `attachImageRedactionBox(...)`
- `attachImageMaskOverlay(el, controller)` -> `cleanup()`

See also: [`@zealakit/media-image`](../image/README.md).
