# Headless UI Adapters Reference (Vanilla DOM)

All 3 Vanilla DOM UI adapters (`@zealakit/media-image-vanilla`, `@zealakit/media-video-vanilla`, `@zealakit/media-audio-vanilla`) follow identical architecture:
- Zero default styles (style with `[data-slot="..."]` attributes and `--media-*` CSS custom properties).
- Built exclusively on public `@zealakit/ui-engine` entrypoints (`.`, `./pointer`, `./keyboard`, `./position`, `./floating`, `./presence`, `./drag`, `./clipboard`).
- Full ARIA keyboard + pointer interactions (`role="region"`, `role="slider"`, `role="separator"`, `role="group"`).
- Always call `.destroy()` (and any returned `attach*` cleanup callbacks) on teardown — making them trivial to wrap inside React `useEffect`, Vue `onMounted`/`onBeforeUnmount`, or Svelte `$effect`.

---

## 1. Setup Pattern

- **Peer deps:** `@zealakit/media-{domain}` and `@zealakit/ui-engine`
- Mark existing HTML elements with `data-slot="..."` attributes, pass the root element to `create*()`, attach optional overlays via `attach*()`, and clean up on unmount.

---

## 2. Image UI (`@zealakit/media-image-vanilla`)

- **Factories:**
  - `createImageStudio(root, options?)` -> `{ controller, setSource, exportImage, destroy }`
  - `attachImageRedactionBox(...)`
  - `attachImageMaskOverlay(el, controller)` -> `cleanup()`
- **`data-slot` & CSS Vars:**
  - `data-slot`: `image-root` (`data-state`), `image-crop-box`, `image-crop-handle` (`data-handle`), `image-compare-handle`, `image-redaction-box`, `image-mask-overlay` (`data-compare-mode`, `data-mask-count`), `image-mask-vertex`
  - CSS vars: `--media-display-width`, `--media-display-height`, `--media-zoom`, `--media-pan-x`, `--media-pan-y`

---

## 3. Video UI (`@zealakit/media-video-vanilla`)

- **Factories:**
  - `createVideoTrimmer(root, options?)` -> `{ controller, exportTrim, destroy }`
  - `attachVideoSegmentTrack(...)`
  - `attachVideoScrubber(el, controller, getBounds, stepMs?)` -> `cleanup()`
- **`data-slot` & CSS Vars:**
  - `data-slot`: `video-root` (`data-state`), `video-trimmer`, `video-trim-handle` (`data-side`), `video-segment-track`, `video-segment-item` (`data-segment-kept`), `video-scrubber` (`data-dragging`)
  - CSS vars: `--media-trim-start`, `--media-trim-end`, `--media-playhead`

---

## 4. Audio UI (`@zealakit/media-audio-vanilla`)

- **Factories:**
  - `createAudioTrimmer(root, options?)` -> `{ controller, exportSplit, destroy }`
  - `attachAudioSpeakerTurns(container, hints, durationMs)` -> `cleanup()`
  - `attachAudioPlayhead(el, controller, getBounds, stepMs?)` -> `cleanup()`
- **`data-slot` & CSS Vars:**
  - `data-slot`: `audio-root` (`data-state`), `audio-waveform`, `audio-speaker-turn` (`data-speaker-turn`), `audio-trim-handle` (`data-side`), `audio-playhead` (`data-dragging`)
  - CSS vars: `--media-trim-start`, `--media-trim-end`, `--media-playhead`
