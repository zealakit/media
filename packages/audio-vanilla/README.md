# @zealakit/media-audio-vanilla

Framework-free DOM waveform, trim handle, speaker-turn, and playhead controller for `@zealakit/media-audio`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-audio`, `@zealakit/ui-engine`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-audio @zealakit/media-audio-vanilla @zealakit/ui-engine
```

---

## Quick Start

```html
<div id="audio-editor">
  <canvas data-slot="audio-waveform" width="600" height="80"></canvas>
  <div data-slot="audio-playhead"></div>
  <button data-slot="audio-trim-handle" data-side="start" aria-label="Start"></button>
  <button data-slot="audio-trim-handle" data-side="end" aria-label="End"></button>
</div>
```

```ts
import {
  attachAudioPlayhead,
  attachAudioSpeakerTurns,
  createAudioTrimmer,
} from "@zealakit/media-audio-vanilla";

const root = document.getElementById("audio-editor")!;
const trimmer = createAudioTrimmer(root, {
  source: audioBlob,
  durationMs: 30_000,
  trimStartMs: 0,
  trimEndMs: 30_000,
});

const playheadEl = root.querySelector('[data-slot="audio-playhead"]') as HTMLElement;
const detachPlayhead = attachAudioPlayhead(playheadEl, trimmer.controller, () =>
  root.getBoundingClientRect(),
);

// Split audio for STT:
const chunks = await trimmer.exportSplit({ maxChunkDurationMs: 15_000 });

// Clean up on unmount:
detachPlayhead();
trimmer.destroy();
```

---

## Exports

- `createAudioTrimmer(root, options?)` -> `{ controller, exportSplit, destroy }`
- `attachAudioSpeakerTurns(container, hints, durationMs)` -> `cleanup()`
- `attachAudioPlayhead(el, controller, getBounds, stepMs?)` -> `cleanup()`

See also: [`@zealakit/media-audio`](../audio/README.md).
