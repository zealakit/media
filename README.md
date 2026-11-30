# @zealakit/media

High-performance Rust/Wasm image, video, and audio processing suite with AI /tools and headless UI adapters.

- Version: `1.0.0-beta.1`
- License: MIT (nqhed - Huy Ed. Nguyen)

Read in [Tiếng Việt](./README_VI.md) | [中文](./README_CN.md).

## Key Capabilities

- **Image Studio & Privacy Redaction:** SIMD adjustments, ROI blur/pixelate/solid redaction (`redactImageRegions`, `<ImageRedactionBox>`), Vision-AI grid composition (`compositeImageGrid`), and `ReadableStream` probing (`probeImageStream`).
- **Video Splice, Audio Assignment, Subtitles & Animated Previews:** Keyframe-aligned multi-cut splicing (`spliceVideo`, `<VideoSegmentTrack>`), zero-reencode audio assignment/replacement (`assignAudioToVideo`, `media_video_assign_audio`), `.srt`/`.vtt` subtitle parsing/remapping, and Animated WebP/GIF89a export (`exportVideoAnimation`).
- **Audio DSP, Loudness & Streaming STT:** EBU R128 loudness & biquad cleanup (`measureLoudness`, `normalizeAudio`), speaker-turn hints (`detectSpeakerHints`), and bounded `ReadableStream` chunking (`splitAudioStreamForStt`).
