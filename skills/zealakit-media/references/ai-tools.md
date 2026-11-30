# AI Agent `/tools` Subpath Reference

Every core package exposes a `/tools` entrypoint built around **reference-based security**: models pass opaque `fileRef` strings rather than inline binary payloads, JSON arguments are cloned into `Object.create(null)` with `__proto__`/`constructor`/`prototype` keys rejected (`MD1006_INVALID_TOOL_ARGS`), and input/output sizes are enforced by `MediaToolPolicy`.

---

## 1. API Differences Between Image vs Video/Audio `/tools`

Pay attention to the host callback and return shape when wiring all three together:

| Package | `createMediaToolExecutor(host, policy)` returns | `host.putBytes` signature | `toOpenAiTools` / `toGeminiTools` / `toAnthropicTools` / `toMcpTools` |
| --- | --- | --- | --- |
| `@zealakit/media-image/tools` | Object `{ tools, execute }` -> call `executor.execute(name, args, { signal? })` | `(bytes, { mimeType, byteLength, fileName? }) => Promise<string>` | **Must pass** `tools` array (`MEDIA_IMAGE_TOOL_DEFINITIONS`) |
| `@zealakit/media-video/tools` | Function `execute(name, args) => Promise<MediaToolResult>` | `(bytes, mimeType: string) => Promise<string>` | Optional arg (defaults to `VIDEO_TOOL_DEFINITIONS`) |
| `@zealakit/media-audio/tools` | Function `execute(name, args) => Promise<MediaToolResult>` | `(bytes, mimeType: string) => Promise<string>` | Optional arg (defaults to `AUDIO_TOOL_DEFINITIONS`) |

### Unified Host Example

```ts
import {
  MEDIA_IMAGE_TOOL_DEFINITIONS,
  createMediaToolExecutor as createImageExecutor,
  toOpenAiTools as imageToOpenAi,
} from "@zealakit/media-image/tools";
import {
  VIDEO_TOOL_DEFINITIONS,
  createMediaToolExecutor as createVideoExecutor,
  toOpenAiTools as videoToOpenAi,
} from "@zealakit/media-video/tools";
import {
  AUDIO_TOOL_DEFINITIONS,
  createMediaToolExecutor as createAudioExecutor,
  toOpenAiTools as audioToOpenAi,
} from "@zealakit/media-audio/tools";

const files = new Map<string, Uint8Array>();
const getBytes = async (ref: string) => {
  const bytes = files.get(ref);
  if (!bytes) throw new Error(`Missing fileRef: ${ref}`);
  return bytes;
};
const storeBytes = async (bytes: Uint8Array) => {
  const ref = `file_${files.size + 1}`;
  files.set(ref, bytes);
  return ref;
};

const imgExec = createImageExecutor({
  getBytes,
  putBytes: async (bytes) => storeBytes(bytes),
});
const vidExec = createVideoExecutor({
  getBytes,
  putBytes: async (bytes) => storeBytes(bytes),
});
const audExec = createAudioExecutor({
  getBytes,
  putBytes: async (bytes) => storeBytes(bytes),
});

// Combine all 24 tool schemas for OpenAI (or toGeminiTools / toAnthropicTools / toMcpTools):
const allOpenAiTools = [
  ...imageToOpenAi(MEDIA_IMAGE_TOOL_DEFINITIONS),
  ...videoToOpenAi(VIDEO_TOOL_DEFINITIONS),
  ...audioToOpenAi(AUDIO_TOOL_DEFINITIONS),
];

// Dispatch router:
async function dispatchTool(name: string, args: unknown) {
  if (name.startsWith("media_image_")) return imgExec.execute(name, args);
  if (name.startsWith("media_video_")) return vidExec(name, args);
  if (name.startsWith("media_audio_")) return audExec(name, args);
  throw new Error(`Unknown tool: ${name}`);
}
```

> Note for `image/tools` `media_image_transform`: optional `metadataUrl` strings are validated as `http:` / `https:` URLs only (`NS9`).

---

## 2. Full 24-Tool Catalog

### Image (`MEDIA_IMAGE_TOOL_DEFINITIONS` — 7 tools)

| Tool name | Required args | Purpose |
| --- | --- | --- |
| `media_image_inspect` | `fileRef` | Read dimensions, format, color space, EXIF orientation without decoding pixels |
| `media_image_transform` | `fileRef` | Crop (`px`/`normalized`), resize, rotate, flip, adjust, watermark (`watermarkRef`), strip metadata, convert (`webp`/`jpeg`/`png`/`avif`) |
| `media_image_optimize_for_ai` | `fileRef` | Resize + strip metadata + compress for `vision-low`, `vision-high`, `ocr-document`, or custom budget |
| `media_image_redact` | `fileRef`, `regions` | Permanently blur, pixelate, or solid-fill sensitive regions (`1..64`) and strip EXIF/XMP/IFD1 |
| `media_image_composite_grid` | `fileRefs` | Stitch `1..16` images into a single Vision-AI contact-sheet grid |
| `media_image_analyze` | `fileRef` | Extract dominant color palette (`1..16`), `thumbhash`/`lqip`/`both`, and `dhash64`/`phash64` |
| `media_image_rasterize_svg` | `fileRef` | Safely validate static SVG and rasterize into `webp`, `png`, or `jpeg` |

### Video (`VIDEO_TOOL_DEFINITIONS` — 9 tools)

| Tool name | Required args | Purpose |
| --- | --- | --- |
| `media_video_inspect` | `fileRef` | Inspect container, duration, dimensions, fps, tracks, chapters, keyframes |
| `media_video_trim` | `fileRef`, `startMs`, `endMs` | Trim clip using `keyframe` or `accurate` mode |
| `media_video_extract_frames` | `fileRef`, `strategy` | Extract frames by `timestamps`, `uniform`, `interval`, `keyframes`, or `scene-delta` (`maxDimension`, `format`) |
| `media_video_demux_audio` | `fileRef` | Demux audio track (`trackIndex`) from video container |
| `media_video_splice` | `fileRef` | Multi-cut splice MP4/MOV via `keepSegments` or `removeSegments` |
| `media_video_export_animation` | `fileRef` | Export short preview as `webp` or `gif` within `maxBytes` |
| `media_video_assign_audio` | `videoFileRef`, `audioFileRef` | Replace or add audio track with `trim-audio`, `loop-audio`, `shortest`, or `keep-all` |
| `media_video_subtitles` | `text` | Parse SRT/VTT, validate overlapping/out-of-bounds cues (`autoResolveOverlaps`), format `srt`/`vtt` |
| `media_video_contact_sheet` | `fileRef` | Build a timestamped WebP contact-sheet grid (`count`, `columns`, `showTimestamps`) |

### Audio (`AUDIO_TOOL_DEFINITIONS` — 8 tools)

| Tool name | Required args | Purpose |
| --- | --- | --- |
| `media_audio_inspect` | `fileRef` | Inspect format, codec, duration, sample rate, channels, bitrate |
| `media_audio_convert` | `fileRef`, `format` | Convert (`wav`, `ogg`, `mp3` w/ adapter), resample (`8000..192000`), mono/stereo, slice `startMs..endMs` |
| `media_audio_trim_silence` | `fileRef` | Detect and strip edge silences (`mode: "edges"`) or clamp internal pauses (`"all"`) |
| `media_audio_split_for_stt` | `fileRef` | Split long audio at silence valleys respecting `maxChunkDurationMs` and `maxChunkBytes` |
| `media_audio_normalize` | `fileRef` | Measure EBU R128 loudness and normalize (`targetLufs`, filters, noise gate) |
| `media_audio_speaker_hints` | `fileRef` | Detect acoustic pitch/energy speaker-turn hints for STT diarization |
| `media_audio_enhance_speech` | `fileRef` | Level per-segment speech loudness, compress, gate noise, and limit true peaks |
| `media_audio_analyze_segments` | `fileRef` | Segment audio into labeled speech/silence intervals with LUFS, SNR, and speaker cluster hints |
