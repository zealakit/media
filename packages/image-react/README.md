# @zealakit/media-image-react

Zero-style, accessible React primitives (`"use client"`) for building image croppers, before/after comparisons, redaction boxes, and polygon masks powered by `@zealakit/media-image`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-image`, `@zealakit/ui-engine`, `react >=18 <20`, `react-dom >=18 <20`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-image @zealakit/media-image-react @zealakit/ui-engine
```

---

## Quick Start

```tsx
"use client";

import {
  ImageCompareHandle,
  ImageCropBox,
  ImageCropHandle,
  ImageRedactionBox,
  ImageRoot,
  useImageState,
} from "@zealakit/media-image-react";

function CropReadout() {
  const state = useImageState();
  return (
    <pre>
      {Math.round(state.crop.width * 100)}% x {Math.round(state.crop.height * 100)}%
    </pre>
  );
}

export function ImageEditor({ src }: { src: string }) {
  return (
    <ImageRoot aspectRatio={1} className="relative overflow-hidden select-none">
      <img src={src} alt="Preview" className="block w-full" />
      <ImageCropBox className="absolute border-2 border-white">
        <ImageCropHandle handle="nw" />
        <ImageCropHandle handle="ne" />
        <ImageCropHandle handle="sw" />
        <ImageCropHandle handle="se" />
      </ImageCropBox>
      <ImageRedactionBox />
      <ImageCompareHandle />
      <CropReadout />
    </ImageRoot>
  );
}
```

### Custom Elements with `asChild`

Every primitive supports `asChild` to merge ARIA attributes, pointer/keyboard handlers, and `data-slot` onto your own element instead of rendering a wrapper `<div>` or `<button>`:

```tsx
<ImageRoot asChild>
  <section className="my-custom-stage">...</section>
</ImageRoot>
```

---

## Exports

- **Components:** `ImageRoot`, `ImageCropBox`, `ImageCropHandle`, `ImageCompareHandle`, `ImageRedactionBox`, `ImageMaskOverlay`, `ImageMaskVertex`
- **Hooks:** `useImageState()`, `useImageContext()`
- **Re-exported core helpers:** `probeImage`, `transformImage`, `MediaError`

---

## Styling Hooks (`data-slot` & CSS Variables)

Components ship zero CSS. Style them via attributes and CSS custom properties:

- `[data-slot="image-root"]` (`data-state="idle" | "ready" | ...`)
- `[data-slot="image-crop-box"]` (`data-aspect-locked="true" | "false"`)
- `[data-slot="image-crop-handle"][data-handle="nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w"]`
- `[data-slot="image-compare-handle"]`, `[data-slot="image-redaction-box"]`
- `[data-slot="image-mask-overlay"]`, `[data-slot="image-mask-vertex"]`
- CSS vars: `--media-display-width`, `--media-display-height`, `--media-zoom`, `--media-pan-x`, `--media-pan-y`

See also: [`@zealakit/media-image`](../image/README.md).
