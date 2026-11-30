# @zealakit/media-audio-react

Zero-style, accessible React primitives (`"use client"`) for building audio waveform displays, trim handles, time rulers, playheads, and speaker/segment navigation powered by `@zealakit/media-audio`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-audio`, `@zealakit/ui-engine`, `react >=18 <20`, `react-dom >=18 <20`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-audio @zealakit/media-audio-react @zealakit/ui-engine
```

---

## Quick Start

```tsx
"use client";

import {
  AudioPlayhead,
  AudioRoot,
  AudioTimeRuler,
  AudioTrimHandle,
  AudioWaveform,
  useAudioState,
} from "@zealakit/media-audio-react";

function AudioReadout() {
  const state = useAudioState();
  return (
    <p>
      Selection: {Math.round(state.trimStartMs)}ms - {Math.round(state.trimEndMs)}ms
    </p>
  );
}

export function PodcastTrimmer({ durationMs }: { durationMs: number }) {
  return (
    <AudioRoot durationMs={durationMs} trimStartMs={0} trimEndMs={durationMs}>
      <AudioTimeRuler stepMs={1000} />
      <AudioWaveform durationMs={durationMs} className="relative h-16 bg-neutral-900">
        <AudioPlayhead className="absolute inset-y-0 w-0.5 bg-amber-400" />
        <AudioTrimHandle side="start" className="absolute inset-y-0 w-2 bg-white" />
        <AudioTrimHandle side="end" className="absolute inset-y-0 w-2 bg-white" />
      </AudioWaveform>
      <AudioReadout />
    </AudioRoot>
  );
}
```

Pass `asChild` on any primitive to forward `data-slot`, ARIA attributes, and pointer/keyboard handlers to your own element.

---

## Exports

- **Components:** `AudioRoot`, `AudioWaveform`, `AudioTrimHandle`, `AudioTimeRuler`, `AudioPlayhead`, `AudioSegmentNav`
- **Hooks:** `useAudioState()`, `useAudioContext()`
- **Re-exported core helpers:** `computeWaveformPeaks`, `convertAudio`, `detectSilence`, `probeAudio`, `splitAudioForStt`, `trimSilence`, `MediaError`

---

## Styling Hooks (`data-slot` & CSS Variables)

- `[data-slot="audio-root"]` (`data-state`), `[data-slot="audio-waveform"]`, `[data-slot="audio-speaker-turn"]`
- `[data-slot="audio-trim-handle"][data-side="start" | "end"]`
- `[data-slot="audio-time-ruler"]`, `[data-slot="audio-playhead"][data-dragging="true" | "false"]`, `[data-slot="audio-segment-nav"]`
- CSS vars: `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`

See also: [`@zealakit/media-audio`](../audio/README.md).
