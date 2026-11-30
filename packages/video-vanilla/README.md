# @zealakit/media-video-vanilla

Framework-free DOM trimmer, segment track, and scrubber controller for `@zealakit/media-video`. Enhances plain HTML `data-slot` elements with pointer/keyboard controls and clean teardown via `.destroy()`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-video`, `@zealakit/ui-engine`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-video @zealakit/media-video-vanilla @zealakit/ui-engine
```

---

## Quick Start

```html
<div id="video-editor">
  <div data-slot="video-trimmer">
    <div data-slot="video-scrubber"></div>
    <button data-slot="video-trim-handle" data-side="start" aria-label="Start"></button>
    <button data-slot="video-trim-handle" data-side="end" aria-label="End"></button>
  </div>
</div>
```

```ts
import {
  attachVideoScrubber,
  attachVideoSegmentTrack,
  createVideoTrimmer,
} from "@zealakit/media-video-vanilla";

const root = document.getElementById("video-editor")!;
const trimmer = createVideoTrimmer(root, {
  source: videoBlob,
  durationMs: 12_000,
  trimStartMs: 1_000,
  trimEndMs: 8_000,
});

const scrubberEl = root.querySelector('[data-slot="video-scrubber"]') as HTMLElement;
const detachScrubber = attachVideoScrubber(scrubberEl, trimmer.controller, () =>
  root.getBoundingClientRect(),
);

const trimmed = await trimmer.exportTrim({ mode: "keyframe" });

// Clean up on unmount:
detachScrubber();
trimmer.destroy();
```

---

## Exports

- `createVideoTrimmer(root, options?)` -> `{ controller, exportTrim, destroy }`
- `attachVideoSegmentTrack(...)`
- `attachVideoScrubber(el, controller, getBounds, stepMs?)` -> `cleanup()`

See also: [`@zealakit/media-video`](../video/README.md).
