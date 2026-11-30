# @zealakit/media-audio-svelte

Zero-style Svelte 5 runes primitives (`$props()`, `child` snippets) for accessible audio waveforms, trim handles, time rulers, playheads, and segment navigation powered by `@zealakit/media-audio`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-audio`, `@zealakit/ui-engine`, `svelte ^5.0.0`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-audio @zealakit/media-audio-svelte @zealakit/ui-engine
```

---

## Quick Start

```svelte
<script lang="ts">
  import {
    AudioPlayhead,
    AudioRoot,
    AudioTimeRuler,
    AudioTrimHandle,
    AudioWaveform,
  } from "@zealakit/media-audio-svelte";

  let { durationMs }: { durationMs: number } = $props();
</script>

<AudioRoot {durationMs} trimStartMs={0} trimEndMs={durationMs}>
  <AudioTimeRuler stepMs={1000} />
  <AudioWaveform {durationMs}>
    <AudioPlayhead />
    <AudioTrimHandle side="start" />
    <AudioTrimHandle side="end" />
  </AudioWaveform>
</AudioRoot>
```

Use `asChild` + `{#snippet child({ props })}` to forward ARIA and drag bindings onto custom elements.

---

## Exports & Styling Hooks

- **Components:** `AudioRoot`, `AudioWaveform`, `AudioTrimHandle`, `AudioTimeRuler`, `AudioPlayhead`, `AudioSegmentNav`
- **Context helpers:** `getAudioContext()`, `setAudioContext()`
- **Selectors & CSS vars:** `[data-slot="audio-*"]`, `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`

See also: [`@zealakit/media-audio`](../audio/README.md).
