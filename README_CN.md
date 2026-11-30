# @zealakit/media

High-performance Rust/Wasm image, video, and audio processing suite with AI /tools and headless UI adapters.

- 版本: `1.0.0-beta.1`
- 许可证: MIT (nqhed - Huy Ed. Nguyen)

阅读 [English](./README.md) | [Tiếng Việt](./README_VI.md).

## 核心能力

- **图像工作室与隐私脱敏：** 亮度/对比度/饱和度/锐化调节、敏感区域模糊/马赛克/色块脱敏（`redactImageRegions`、`<ImageRedactionBox>`）、Vision AI 网格拼图（`compositeImageGrid`）与 `ReadableStream` 探测（`probeImageStream`）。
- **视频多段剪辑、音频合成、字幕与动图导出：** 关键帧对齐多段剪辑（`spliceVideo`、`<VideoSegmentTrack>`）、无重编码音轨替换/追加（`assignAudioToVideo`、`media_video_assign_audio`）、`.srt`/`.vtt` 字幕解析与时间重映射，以及 Animated WebP/GIF89a 导出（`exportVideoAnimation`）。
- **音频 DSP、EBU R128 响度与流式 STT：** EBU R128 响度测量与双二阶滤波归一化（`measureLoudness`、`normalizeAudio`）、说话人切换提示（`detectSpeakerHints`）与有界流式分段（`splitAudioStreamForStt`）。
