# @zealakit/media

High-performance Rust/Wasm image, video, and audio processing suite with AI /tools and headless UI adapters.

- Phiên bản: `1.0.0-beta.1`
- Giấy phép: MIT (nqhed - Huy Ed. Nguyen)

Đọc bằng [English](./README.md) | [中文](./README_CN.md).

## Tính năng chính

- **Studio Ảnh & Che PII:** Chỉnh sáng/tương phản/bão hoà/làm nét, làm mờ/che vùng nhạy cảm (`redactImageRegions`, `<ImageRedactionBox>`), ghép lưới Vision AI (`compositeImageGrid`) và đọc `ReadableStream` (`probeImageStream`).
- **Cắt Ghép Video, Gán Âm thanh, Phụ đề & Ảnh động:** Cắt ghép nhiều đoạn theo keyframe (`spliceVideo`, `<VideoSegmentTrack>`), gán/thay thế âm thanh không re-encode (`assignAudioToVideo`, `media_video_assign_audio`), xử lý phụ đề `.srt`/`.vtt`, và xuất Animated WebP/GIF89a (`exportVideoAnimation`).
- **DSP Âm thanh, Chuẩn hoá EBU R128 & STT Stream:** Đo/chuẩn hoá LUFS + lọc nhiễu biquad (`measureLoudness`, `normalizeAudio`), gợi ý đổi người nói (`detectSpeakerHints`) và cắt chunk `ReadableStream` (`splitAudioStreamForStt`).
