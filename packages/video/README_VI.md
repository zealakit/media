# @zealakit/media-video

Zero-dependency Rust/Wasm video container inspector, trimmer, and AI /tools.

- Phiên bản: `1.0.0-beta.1`
- Giấy phép: MIT (nqhed - Huy Ed. Nguyen)

Đọc bằng [English](./README.md) | [中文](./README_CN.md).

## Tính năng chính

- `probeVideo` / `probeVideoStream`: Kiểm tra metadata ISO-BMFF & WebM.
- `trimVideo` / `spliceVideo`: Cắt ghép video theo keyframe không re-encode.
- `assignAudioToVideo`: Gán hoặc thay thế track âm thanh (`.m4a`/`.mp4`/`.mov`, ADTS `.aac`, `.mp3` zero-reencode; `.wav`/`.ogg` qua WebCodecs hoặc adapter).
- `demuxAudioTrack`, `parseSubtitles`, `remapSubtitles`, `formatSubtitles`, `exportVideoAnimation`.
- `/tools`: 7 schema AI tool bao gồm `media_video_assign_audio`.
