# @zealakit/media-video-react

Zero-style, accessible React primitives (`"use client"`) for building video trimmers, segment tracks, scrubbers, time rulers, and chapter markers powered by `@zealakit/media-video`.

- **Version:** `1.0.0-beta.1`
- **Peer dependencies:** `@zealakit/media-video`, `@zealakit/ui-engine`, `react >=18 <20`, `react-dom >=18 <20`
- **License:** MIT (`nqhed - Huy Ed. Nguyen`)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md)

---

## Install

```bash
npm install @zealakit/media-video @zealakit/media-video-react @zealakit/ui-engine
```

---

## Quick Start

```tsx
"use client";

import {
  VideoRoot,
  VideoScrubber,
  VideoSegmentTrack,
  VideoTimelineRuler,
  VideoTrimHandle,
  VideoTrimmer,
  useVideoState,
} from "@zealakit/media-video-react";

function TrimReadout() {
  const state = useVideoState();
  return (
    <p>
      Trim: {Math.round(state.trimStartMs)}ms - {Math.round(state.trimEndMs)}ms
    </p>
  );
}

export function ClipEditor({ durationMs }: { durationMs: number }) {
  return (
    <VideoRoot durationMs={durationMs} trimStartMs={0} trimEndMs={durationMs}>
      <VideoTimelineRuler stepMs={1000} />
      <VideoTrimmer className="relative h-12 bg-neutral-900">
        <VideoSegmentTrack
          durationMs={durationMs}
          segments={[{ startMs: 0, endMs: durationMs, kept: true }]}
        />
        <VideoScrubber className="absolute inset-y-0 w-0.5 bg-yellow-400" />
        <VideoTrimHandle side="start" className="absolute inset-y-0 w-2 bg-white" />
        <VideoTrimHandle side="end" className="absolute inset-y-0 w-2 bg-white" />
      </VideoTrimmer>
      <TrimReadout />
    </VideoRoot>
  );
}
```

Use `asChild` on any primitive to forward `data-slot`, ARIA slider attributes, and pointer/keyboard listeners onto your own component.

---

## Exports

- **Components:** `VideoRoot`, `VideoTrimmer`, `VideoTrimHandle`, `VideoSegmentTrack`, `VideoTimelineRuler`, `VideoScrubber`, `VideoChapterMarkers`
- **Hooks:** `useVideoState()`, `useVideoContext()`
- **Re-exported core helpers:** `probeVideo`, `trimVideo`, `MediaError`

---

## Styling Hooks (`data-slot` & CSS Variables)

- `[data-slot="video-root"]` (`data-state`), `[data-slot="video-trimmer"]`
- `[data-slot="video-trim-handle"][data-side="start" | "end"]`
- `[data-slot="video-segment-track"]`, `[data-slot="video-segment-item"][data-segment-kept="true" | "false"]`
- `[data-slot="video-timeline-ruler"]`, `[data-slot="video-scrubber"][data-dragging="true" | "false"]`, `[data-slot="video-chapter-markers"]`
- CSS vars: `--media-playhead`, `--media-trim-start`, `--media-trim-end`, `--media-ruler-step`

See also: [`@zealakit/media-video`](../video/README.md).
