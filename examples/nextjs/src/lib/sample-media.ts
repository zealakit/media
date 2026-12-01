export const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="320" height="180" rx="16" fill="url(#bg)"/>
  <circle cx="96" cy="90" r="46" fill="#38bdf8"/>
  <rect x="164" y="48" width="108" height="84" rx="12" fill="#818cf8"/>
</svg>`;

export function buildSampleWav(
  durationSec = 1.6,
  sampleRate = 16_000,
): Uint8Array {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    // Two speech-like bursts separated by a quiet valley around 0.6s..0.95s
    const active = (t > 0.1 && t < 0.55) || (t > 0.95 && t < 1.45);
    const amp = active ? 0.35 : 0.002;
    const sample = Math.sin(2 * Math.PI * 240 * t) * amp;
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }

  return new Uint8Array(buf);
}

export function buildSampleAnimationFrames(
  frameCount = 4,
  width = 96,
  height = 64,
): readonly {
  readonly index: number;
  readonly timestampMs: number;
  readonly width: number;
  readonly height: number;
  readonly format: "raw-rgba";
  readonly data: Uint8Array;
  readonly byteLength: number;
}[] {
  const frames = [];
  for (let f = 0; f < frameCount; f += 1) {
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        data[idx] = (x * 2 + f * 50) & 255;
        data[idx + 1] = (y * 3 + f * 30) & 255;
        data[idx + 2] = 200;
        data[idx + 3] = 255;
      }
    }
    frames.push({
      index: f,
      timestampMs: f * 200,
      width,
      height,
      format: "raw-rgba" as const,
      data,
      byteLength: data.byteLength,
    });
  }
  return frames;
}

export const SAMPLE_SRT = `1
00:00:00,500 --> 00:00:02,000
Intro frame

2
00:00:02,500 --> 00:00:04,500
Trimmed segment line
`;

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    ).toString("base64");
  }
  const CHUNK_SIZE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += CHUNK_SIZE) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK_SIZE)));
  }
  return btoa(parts.join(""));
}
