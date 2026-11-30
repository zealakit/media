# @zealakit/media-video-vue

Zero-style, pure TypeScript Vue 3 primitives (`defineComponent` + `h()`) for accessible video trimming, segment tracks, scrubbers, rulers, and chapter markers powered by `@zealakit/media-video`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-video`, `@zealakit/ui-engine`, `vue >=3.4 <4`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-video @zealakit/media-video-vue @zealakit/ui-engine
```

---

## Quick Start

```vue
<script setup lang="ts">
import {
  VideoRoot,
  VideoScrubber,
  VideoTimelineRuler,
  VideoTrimHandle,
  VideoTrimmer,
} from "@zealakit/media-video-vue";

defineProps<{ durationMs: number }>();
</script>

<template>
  <VideoRoot :duration-ms="durationMs" :trim-start-ms="0" :trim-end-ms="durationMs">
    <VideoTimelineRuler :step-ms="1000" />
    <VideoTrimmer class="relative h-12">
      <VideoScrubber />
      <VideoTrimHandle side="start" />
      <VideoTrimHandle side="end" />
    </VideoTrimmer>
  </VideoRoot>
</template>
```

Pass `:as-child="true"` with a single VNode child to render onto your own custom element.

---

## Exports & Styling Hooks

- **Components:** `VideoRoot`, `VideoTrimmer`, `VideoTrimHandle`, `VideoSegmentTrack`, `VideoTimelineRuler`, `VideoScrubber`, `VideoChapterMarkers`
- **Selectors & CSS vars:** `[data-slot="video-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`

See also: [`@zealakit/media-video`](../video/README.md).
