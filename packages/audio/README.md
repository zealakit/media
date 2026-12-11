# @zealakit/media-audio

[English](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md) · [Tiếng Việt](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.vi-VN.md) · [中文](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.zh-CN.md) · [Русский](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ru-RU.md) · [Español](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.es-ES.md) · [日本語](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.ja-JP.md) · [ລາວ](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.lo-LA.md) · [Français](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.fr-FR.md) · [Deutsch](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.de-DE.md)

Zero-dependency Rust + WebAssembly audio inspection, resampling, EBU R128 loudness normalization, speech enhancement, silence trimming, speaker-turn hints, and Whisper/STT chunk splitting.

Status: **`1.0.0-beta.3` — beta pre-release; APIs may change until `1.0.0`.**

> **Note**
> `@zealakit/media-audio` has `"dependencies": {}` and `"peerDependencies": {}`. It supports WAV, MP3, OGG, FLAC, M4A/MP4, WebM decode (`AudioContext`/adapter fallback for extra formats), WAV & OGG encode (plus MP3 via `registerAudioEncoderAdapter`), and STT silence-valley chunking.

## Quick Install & Usage

```bash
npm install @zealakit/media-audio
```

```ts
import { enhanceSpeech, probeAudio, splitAudioForStt } from "@zealakit/media-audio";

const info = await probeAudio(audio);
const enhanced = await enhanceSpeech(audio, { targetLufs: -16, format: "wav" });
const stt = await splitAudioForStt(enhanced.data, {
  format: "wav",
  sampleRate: 16_000,
  channels: 1,
  maxChunkDurationMs: 30_000,
});
```

---

### 👉 [Read full documentation](https://github.com/zealakit/media/blob/main/docs/packages/audio/overview.en-US.md)

---

## License

MIT. See [LICENSE](https://github.com/zealakit/media/blob/main/LICENSE).
