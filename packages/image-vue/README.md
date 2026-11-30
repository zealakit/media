# @zealakit/media-image-vue

Zero-style, pure TypeScript Vue 3 primitives (`defineComponent` + `h()`) for image cropping, comparison, redaction boxes, and polygon masks powered by `@zealakit/media-image`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-image`, `@zealakit/ui-engine`, `vue >=3.4 <4`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-image @zealakit/media-image-vue @zealakit/ui-engine
```

---

## Quick Start

Works directly in `<template>` SFCs or pure TypeScript `setup()` render functions:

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
    <img :src="src" alt="Preview" class="block w-full" />
    <ImageCropBox class="absolute border-2 border-white">
      <ImageCropHandle handle="nw" />
      <ImageCropHandle handle="ne" />
      <ImageCropHandle handle="sw" />
      <ImageCropHandle handle="se" />
    </ImageCropBox>
  </ImageRoot>
</template>
```

### Custom Elements with `asChild`

Pass `:as-child="true"` with a single child element inside the default slot to forward `data-slot`, ARIA attributes, and event bindings directly:

```vue
<ImageRoot :as-child="true">
  <section class="custom-stage">...</section>
</ImageRoot>
```

---

## Exports

- **Components:** `ImageRoot`, `ImageCropBox`, `ImageCropHandle`, `ImageCompareHandle`, `ImageRedactionBox`, `ImageMaskOverlay`, `ImageMaskVertex`
- **Re-exported core helpers:** `probeImage`, `transformImage`, `MediaError`

---

## Styling Hooks (`data-slot` & CSS Variables)

- `[data-slot="image-root"]`, `[data-slot="image-crop-box"]`, `[data-slot="image-crop-handle"][data-handle="..."]`
- `[data-slot="image-compare-handle"]`, `[data-slot="image-redaction-box"]`
- `[data-slot="image-mask-overlay"]`, `[data-slot="image-mask-vertex"]`
- CSS vars: `--media-display-width`, `--media-display-height`, `--media-zoom`, `--media-pan-x`, `--media-pan-y`

See also: [`@zealakit/media-image`](../image/README.md).
