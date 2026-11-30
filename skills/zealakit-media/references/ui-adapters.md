# Headless UI Adapters Reference

All 12 UI adapters follow identical architecture:
- Zero default styles (style with `[data-slot="..."]` attributes and `--media-*` CSS custom properties).
- Built exclusively on public `@zealakit/ui-engine` entrypoints (`.`, `./pointer`, `./keyboard`, `./position`, `./floating`, `./presence`, `./drag`, `./clipboard`).
- Polymorphic `asChild` API (NO `as` prop, NO `render` prop).
- Full ARIA keyboard + pointer interactions (`role="region"`, `role="slider"`, `role="separator"`, `role="group"`).

---

## 1. Framework Setup & Patterns

### React (`*-react`, `"use client"`)

- Peer deps: `@zealakit/media-{domain}`, `@zealakit/ui-engine`, `react >=18 <20`, `react-dom >=18 <20`
- Pass `asChild` to forward props, refs, ARIA, and event handlers onto a single child element:
  `<ImageRoot asChild><section className="stage">...</section></ImageRoot>`

### Vue 3 (`*-vue`, Pure `.ts` `defineComponent` + `h()`)

- Peer deps: `@zealakit/media-{domain}`, `@zealakit/ui-engine`, `vue >=3.4 <4`
- Works in both `<template>` SFCs and TypeScript `render()` functions.
- Pass `:as-child="true"` with a single VNode in the default slot (more/fewer throws `MD5002_INVALID_AS_CHILD`).

### Svelte 5 (`*-svelte`, Runes + `svelte-package`)

- Peer deps: `@zealakit/media-{domain}`, `@zealakit/ui-engine`, `svelte ^5.0.0`
- Use `asChild` + `{#snippet child({ props })}...{/snippet}`:
  ```svelte
  <VideoRoot durationMs={10000} asChild>
    {#snippet child({ props })}
      <section {...props}>...</section>
    {/snippet}
  </VideoRoot>
  ```

### Vanilla DOM (`*-vanilla`)

- Peer deps: `@zealakit/media-{domain}`, `@zealakit/ui-engine`
- Mark existing HTML elements with `data-slot="..."` attributes, pass root to `create*()`, attach optional overlays via `attach*()`, and ALWAYS call cleanup functions + `.destroy()` on teardown.

---

## 2. Image UI Primitives (`image-{react,vue,svelte,vanilla}`)

- **React/Vue/Svelte Components:**
  - `ImageRoot` (`aspectRatio?`, `dir?` in Svelte, `controller?` in React)
  - `ImageCropBox`
  - `ImageCropHandle` (`handle: "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w"`)
  - `ImageCompareHandle`
  - `ImageRedactionBox`
  - `ImageMaskOverlay`
  - `ImageMaskVertex`
  - Context: React `useImageState()` / `useImageContext()`; Svelte `getImageContext()` / `setImageContext()`
- **Vanilla API (`@zealakit/media-image-vanilla`):**
  - `createImageStudio(root, options?)` -> `{ controller, setSource, exportImage, destroy }`
  - `attachImageRedactionBox(...)`, `attachImageMaskOverlay(el, controller)`
- **`data-slot` & CSS Vars:**
  - `data-slot`: `image-root` (`data-state`), `image-crop-box` (`data-aspect-locked`), `image-crop-handle` (`data-handle`), `image-compare-handle`, `image-redaction-box`, `image-mask-overlay` (`data-compare-mode`, `data-mask-count`), `image-mask-vertex`
  - CSS vars: `--media-display-width`, `--media-display-height`, `--media-zoom`, `--media-pan-x`, `--media-pan-y`

---

## 3. Video UI Primitives (`video-{react,vue,svelte,vanilla}`)

- **React/Vue/Svelte Components:**
  - `VideoRoot` (`durationMs?`, `trimStartMs?`, `trimEndMs?`, `controller?` in React)
  - `VideoTrimmer`
  - `VideoTrimHandle` (`side: "start" | "end"`)
  - `VideoSegmentTrack` (`segments`, `durationMs`)
  - `VideoTimelineRuler` (`stepMs?`)
  - `VideoScrubber`
  - `VideoChapterMarkers` (`chapters?`)
  - Context: React `useVideoState()` / `useVideoContext()`; Svelte `getVideoContext()` / `setVideoContext()`
- **Vanilla API (`@zealakit/media-video-vanilla`):**
  - `createVideoTrimmer(root, options?)` -> `{ controller, exportTrim, destroy }`
  - `attachVideoSegmentTrack(...)`, `attachVideoScrubber(el, controller, getBounds, stepMs?)`
- **`data-slot` & CSS Vars:**
  - `data-slot`: `video-root` (`data-state`), `video-trimmer`, `video-trim-handle` (`data-side`), `video-segment-track` (`data-segment-count`), `video-segment-item` (`data-segment-kept`), `video-timeline-ruler` (`data-duration-ms`), `video-scrubber` (`data-dragging`), `video-chapter-markers` (`data-chapter-count`), `video-chapter-marker` (`data-chapter-active`)
  - CSS vars: `--media-trim-start`, `--media-trim-end`, `--media-playhead`, `--media-ruler-step`

---

## 4. Audio UI Primitives (`audio-{react,vue,svelte,vanilla}`)

- **React/Vue/Svelte Components:**
  - `AudioRoot` (`durationMs?`, `trimStartMs?`, `trimEndMs?`, `controller?` in React)
  - `AudioWaveform` (`durationMs?`, `speakerHints?`)
  - `AudioTrimHandle` (`side: "start" | "end"`)
  - `AudioTimeRuler` (`stepMs?`)
  - `AudioPlayhead`
  - `AudioSegmentNav` (`segments?`)
  - Context: React `useAudioState()` / `useAudioContext()`; Svelte `getAudioContext()` / `setAudioContext()`
- **Vanilla API (`@zealakit/media-audio-vanilla`):**
  - `createAudioTrimmer(root, options?)` -> `{ controller, exportSplit, destroy }`
  - `attachAudioSpeakerTurns(container, hints, durationMs)`, `attachAudioPlayhead(el, controller, getBounds, stepMs?)`
- **`data-slot` & CSS Vars:**
  - `data-slot`: `audio-root` (`data-state`), `audio-waveform`, `audio-speaker-turn` (`data-speaker-turn`), `audio-trim-handle` (`data-side`), `audio-time-ruler` (`data-duration-ms`), `audio-playhead` (`data-dragging`), `audio-segment-nav` (`data-segment-count`), `audio-segment-item` (`data-segment-kind`, `data-active`)
  - CSS vars: `--media-trim-start`, `--media-trim-end`, `--media-playhead`, `--media-ruler-step`
