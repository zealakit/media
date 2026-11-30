# @zealakit/media-video-svelte

Zero-style Svelte 5 runes primitives (`$props()`, `child` snippets) for accessible video trimming, segment tracks, scrubbers, rulers, and chapter markers powered by `@zealakit/media-video`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-video`, `@zealakit/ui-engine`, `svelte ^5.0.0`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-video @zealakit/media-video-svelte @zealakit/ui-engine
```

---

## Quick Start

```svelte
<script lang="ts">
  import {
    VideoRoot,
    VideoScrubber,
    VideoTimelineRuler,
    VideoTrimHandle,
    VideoTrimmer,
  } from "@zealakit/media-video-svelte";

  let { durationMs }: { durationMs: number } = $props();
</script>

<VideoRoot {durationMs} trimStartMs={0} trimEndMs={durationMs}>
  <VideoTimelineRuler stepMs={1000} />
  <VideoTrimmer>
    <VideoScrubber />
    <VideoTrimHandle side="start" />
    <VideoTrimHandle side="end" />
  </VideoTrimmer>
</VideoRoot>
```

Use `asChild` + `{#snippet child({ props })}` to render custom elements while keeping all ARIA & pointer bindings.

---

## Exports & Styling Hooks

- **Components:** `VideoRoot`, `VideoTrimmer`, `VideoTrimHandle`, `VideoSegmentTrack`, `VideoTimelineRuler`, `VideoScrubber`, `VideoChapterMarkers`
- **Context helpers:** `getVideoContext()`, `setVideoContext()`
- **Selectors & CSS vars:** `[data-slot="video-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`

See also: [`@zealakit/media-video`](../video/README.md).
