# @zealakit/media-video

Zero-dependency Rust/Wasm video container inspector, trimmer, and AI /tools.

- 版本: `1.0.0-beta.1`
- 许可证: MIT (nqhed - Huy Ed. Nguyen)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md).

## 核心功能

- `probeVideo` / `probeVideoStream`：ISO-BMFF 与 WebM 容器元数据探测。
- `trimVideo` / `spliceVideo`：关键帧对齐无重编码裁剪与多段拼接。
- `assignAudioToVideo`：替换或追加音轨（`.m4a`/`.mp4`/`.mov`、ADTS `.aac`、`.mp3` 零重编码；`.wav`/`.ogg` 通过 WebCodecs 或适配器）。
- `demuxAudioTrack`、`parseSubtitles`、`remapSubtitles`、`formatSubtitles`、`exportVideoAnimation`。
- `/tools`：包含 `media_video_assign_audio` 在内的 7 个 AI 工具 Schema。
