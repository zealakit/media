# @zealakit/media-image-svelte

Zero-style Svelte 5 runes primitives (`$props()`, `child` snippets) for accessible image cropping, before/after comparison, redaction boxes, and polygon masks powered by `@zealakit/media-image`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-image`, `@zealakit/ui-engine`, `svelte ^5.0.0`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-image @zealakit/media-image-svelte @zealakit/ui-engine
```

---

## Quick Start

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
  <img {src} alt="Preview" />
  <ImageCropBox>
    <ImageCropHandle handle="nw" />
    <ImageCropHandle handle="ne" />
    <ImageCropHandle handle="sw" />
    <ImageCropHandle handle="se" />
  </ImageCropBox>
</ImageRoot>
```

### Custom Elements with `asChild` + `child` Snippet

```svelte
<ImageRoot asChild>
  {#snippet child({ props })}
    <section {...props} class="custom-stage">...</section>
  {/snippet}
</ImageRoot>
```

---

## Exports & Styling Hooks

- **Components:** `ImageRoot`, `ImageCropBox`, `ImageCropHandle`, `ImageCompareHandle`, `ImageRedactionBox`, `ImageMaskOverlay`, `ImageMaskVertex`
- **Context helpers:** `getImageContext()`, `setImageContext()`
- **Styling:** `[data-slot="image-root"]`, `[data-slot="image-crop-box"]`, `[data-slot="image-crop-handle"][data-handle="..."]`, `[data-slot="image-compare-handle"]`, `[data-slot="image-redaction-box"]`, `[data-slot="image-mask-overlay"]`, `[data-slot="image-mask-vertex"]`

See also: [`@zealakit/media-image`](../image/README.md).
