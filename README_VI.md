# @zealakit/media

High-performance Rust/Wasm image, video, and audio processing suite with AI /tools, headless UI adapters (npm), và crate Rust thuần (`crates.io`).

- Phiên bản: `1.0.0-beta.1`
- Giấy phép: MIT (nqhed - Huy Ed. Nguyen)

Đọc bằng [English](./README.md) | [中文](./README_CN.md).

## Tính năng chính

- **Studio Ảnh & Che PII:** Chỉnh sáng/tương phản/bão hoà/làm nét, làm mờ/che vùng nhạy cảm (`redactImageRegions`, `<ImageRedactionBox>`), ghép lưới Vision AI (`compositeImageGrid`) và đọc `ReadableStream` (`probeImageStream`).
- **Cắt Ghép Video, Gán Âm thanh, Phụ đề & Ảnh động:** Cắt ghép nhiều đoạn theo keyframe (`spliceVideo`, `<VideoSegmentTrack>`), gán/thay thế âm thanh không re-encode (`assignAudioToVideo`, `media_video_assign_audio`), xử lý phụ đề `.srt`/`.vtt`, và xuất Animated WebP/GIF89a (`exportVideoAnimation`).
- **DSP Âm thanh, Chuẩn hoá EBU R128 & STT Stream:** Đo/chuẩn hoá LUFS + lọc nhiễu biquad (`measureLoudness`, `normalizeAudio`), gợi ý đổi người nói (`detectSpeakerHints`) và cắt chunk `ReadableStream` (`splitAudioStreamForStt`).

## Phân phối song song Rust (`crates.io`) & Wasm (`npm`)

Cài trực tiếp crate tổng hợp `zealakit-media` hoặc từng crate chuyên biệt (`zealakit-media-common`, `zealakit-media-image`, `zealakit-media-image-avif`, `zealakit-media-video`, `zealakit-media-audio`):

```toml
[dependencies]
zealakit-media = "1.0.0-beta.1"
```

- Bản Rust native mặc định không bật `wasm-abi` (an toàn bộ nhớ 100%, không export symbol C-ABI).
- Bản Wasm cho npm (`pnpm build:wasm`) bật `--features wasm-abi`.
- Kiểm tra cả npm và Cargo trước khi phát hành bằng `pnpm release:check` (`pnpm pack:packages` + `pnpm cargo:check`).
