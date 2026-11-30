export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatMs(ms: number): string {
  const sec = Math.max(0, ms / 1000);
  const mins = Math.floor(sec / 60);
  const rem = (sec % 60).toFixed(2).padStart(5, "0");
  return mins > 0 ? `${mins}:${rem}` : `${rem}s`;
}

export function downloadBytes(
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function generateStudioTestCardPng(): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 600;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new Uint8Array(0);

  const grad = ctx.createLinearGradient(0, 0, 960, 600);
  grad.addColorStop(0, "#102347");
  grad.addColorStop(0.55, "#1b3668");
  grad.addColorStop(1, "#0f172a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 600);

  // Color calibration swatches
  const swatches = [
    "#ef4444",
    "#f59e0b",
    "#10b981",
    "#3b82f6",
    "#8b5cf6",
    "#ec4899",
  ];
  swatches.forEach((color, idx) => {
    ctx.fillStyle = color;
    ctx.fillRect(48 + idx * 72, 48, 60, 34);
  });

  // Simulated ID / License Plate PII card for redaction demo
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.fillRect(48, 120, 420, 210);
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 24px system-ui, sans-serif";
  ctx.fillText("ZEALAKIT STUDIO TEST CARD", 70, 166);
  ctx.font = "18px monospace";
  ctx.fillStyle = "#334155";
  ctx.fillText("SUBJECT: JANE DOE  |  ID: 8942-9910", 70, 212);
  ctx.fillText("PLATE:   51A-999.88 (PII REGION)", 70, 246);
  ctx.fillStyle = "#2563eb";
  ctx.fillRect(70, 272, 190, 36);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 15px sans-serif";
  ctx.fillText("REDACTABLE ZONE", 88, 295);

  // Sharp radial target on right side for sharpen / crop / AI tests
  ctx.strokeStyle = "#7aa2ff";
  ctx.lineWidth = 3;
  for (let r = 36; r <= 156; r += 30) {
    ctx.beginPath();
    ctx.arc(720, 300, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "16px monospace";
  ctx.fillText("960 x 600  |  SIMD / AI VISION READY", 48, 540);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) return new Uint8Array(0);
  return new Uint8Array(await blob.arrayBuffer());
}

export function encodePcm16Wav(
  channels: readonly Float32Array[],
  sampleRate: number,
): Uint8Array {
  const chCount = channels.length;
  const frames = channels[0]?.length ?? 0;
  const dataBytes = frames * chCount * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i += 1)
      view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, chCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * chCount * 2, true);
  view.setUint16(32, chCount * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let off = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < chCount; c += 1) {
      const sample = Math.max(-1, Math.min(1, channels[c]?.[i] ?? 0));
      view.setInt16(off, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      off += 2;
    }
  }
  return new Uint8Array(buf);
}

export async function decodeAudioContainerToWav(
  bytes: Uint8Array,
): Promise<Uint8Array | null> {
  if (typeof AudioContext === "undefined") return null;
  const ctx = new AudioContext();
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const audioBuf = await ctx.decodeAudioData(copy.buffer);
    const channels: Float32Array[] = [];
    for (let c = 0; c < audioBuf.numberOfChannels; c += 1) {
      channels.push(audioBuf.getChannelData(c));
    }
    return encodePcm16Wav(channels, audioBuf.sampleRate);
  } catch {
    return null;
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export type CapturedFrame = {
  readonly index: number;
  readonly timestampMs: number;
  readonly width: number;
  readonly height: number;
  readonly format: "raw-rgba";
  readonly data: Uint8Array;
  readonly byteLength: number;
};

export async function captureFramesFromVideo(
  videoEl: HTMLVideoElement,
  startMs: number,
  endMs: number,
  count: number,
  width = 320,
  height = 180,
): Promise<CapturedFrame[]> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  const prevTime = videoEl.currentTime;
  const frames: CapturedFrame[] = [];
  const span = Math.max(200, endMs - startMs);

  for (let i = 0; i < count; i += 1) {
    const timestampMs = startMs + (span * i) / Math.max(1, count - 1);
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        videoEl.removeEventListener("seeked", onSeeked);
        resolve();
      };
      videoEl.addEventListener("seeked", onSeeked);
      videoEl.currentTime = timestampMs / 1000;
    });
    ctx.drawImage(videoEl, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const data = new Uint8Array(
      rgba.buffer,
      rgba.byteOffset,
      rgba.byteLength,
    ).slice();
    frames.push({
      index: i,
      timestampMs,
      width,
      height,
      format: "raw-rgba",
      data,
      byteLength: data.byteLength,
    });
  }
  videoEl.currentTime = prevTime;
  return frames;
}
