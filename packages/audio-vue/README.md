# @zealakit/media-audio-vue

Zero-style, pure TypeScript Vue 3 primitives (`defineComponent` + `h()`) for accessible audio waveforms, trim handles, time rulers, playheads, and segment navigation powered by `@zealakit/media-audio`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-audio`, `@zealakit/ui-engine`, `vue >=3.4 <4`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-audio @zealakit/media-audio-vue @zealakit/ui-engine
```

---

## Quick Start

```vue
<script setup lang="ts">
import {
  AudioPlayhead,
  AudioRoot,
  AudioTimeRuler,
  AudioTrimHandle,
  AudioWaveform,
} from "@zealakit/media-audio-vue";

defineProps<{ durationMs: number }>();
</script>

<template>
  <AudioRoot :duration-ms="durationMs" :trim-start-ms="0" :trim-end-ms="durationMs">
    <AudioTimeRuler :step-ms="1000" />
    <AudioWaveform :duration-ms="durationMs" class="relative h-16">
      <AudioPlayhead />
      <AudioTrimHandle side="start" />
      <AudioTrimHandle side="end" />
    </AudioWaveform>
  </AudioRoot>
</template>
```

Pass `:as-child="true"` with a single VNode child to merge props onto your own custom tag.

---

## Exports & Styling Hooks

- **Components:** `AudioRoot`, `AudioWaveform`, `AudioTrimHandle`, `AudioTimeRuler`, `AudioPlayhead`, `AudioSegmentNav`
- **Selectors & CSS vars:** `[data-slot="audio-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`

See also: [`@zealakit/media-audio`](../audio/README.md).
