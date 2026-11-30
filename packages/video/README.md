# @zealakit/media-video

Zero-dependency Rust/Wasm video container inspector, trimmer, and AI /tools.

- Version: `1.0.0-beta.1`
- License: MIT (nqhed - Huy Ed. Nguyen)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md).

## Key Features

- `probeVideo` / `probeVideoStream`: ISO-BMFF & WebM inspection.
- `trimVideo` / `spliceVideo`: Keyframe-aligned stream-copy and multi-cut splicing.
- `assignAudioToVideo`: Replace or add audio tracks (`.m4a`/`.mp4`/`.mov`, ADTS `.aac`, `.mp3` zero-reencode; `.wav`/`.ogg` via WebCodecs or adapter).
- `demuxAudioTrack`, `parseSubtitles`, `remapSubtitles`, `formatSubtitles`, `exportVideoAnimation`.
- `/tools`: 7 AI tool schemas including `media_video_assign_audio`.
