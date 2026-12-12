import {
  MediaError,
  type CompressVideoOptions,
  type ExtractFramesOptions,
  type ExtractedFrame,
  type MediaCallOptions,
  type MediaInput,
  type VideoCapabilities,
  type VideoCodecAdapter,
  type VideoCompressResult,
  type VideoCompressionPlan,
  type VideoProbeResult,
  type VideoTrimOptions,
  type VideoTrimResult,
} from "./types.js";

let registeredAdapter: VideoCodecAdapter | null = null;

export function registerVideoCodecAdapter(
  adapter: VideoCodecAdapter | null,
): void {
  registeredAdapter = adapter;
}

export function getRegisteredVideoCodecAdapter(): VideoCodecAdapter | null {
  return registeredAdapter;
}

export function normalizeWebCodecsString(fourcc: string): string {
  switch (fourcc) {
    case "avc1":
      return "avc1.42E01E";
    case "hvc1":
    case "hev1":
      return "hvc1.1.6.L93.B0";
    case "vp09":
    case "V_VP9":
      return "vp09.00.10.08";
    case "av01":
    case "V_AV1":
      return "av01.0.04M.08";
    default:
      return fourcc;
  }
}

export async function getVideoCapabilities(): Promise<VideoCapabilities> {
  const g = globalThis as unknown as {
    readonly VideoDecoder?: unknown;
    readonly VideoEncoder?: unknown;
  };
  const webCodecsDecode = typeof g.VideoDecoder === "function";
  const webCodecsEncode = typeof g.VideoEncoder === "function";
  const hasCustomCodecAdapter = registeredAdapter !== null;
  return {
    webCodecsDecode,
    webCodecsEncode,
    keyframeTrimSupported: true,
    accurateTrimSupported:
      (webCodecsDecode && webCodecsEncode) || hasCustomCodecAdapter,
    hasCustomCodecAdapter,
  };
}

export async function decodeFramesWithAdapterOrWebCodecs(
  input: MediaInput,
  probe: VideoProbeResult,
  options: ExtractFramesOptions,
): Promise<readonly ExtractedFrame[]> {
  if (registeredAdapter !== null) {
    return registeredAdapter.decodeFrames(input, probe, options);
  }
  const caps = await getVideoCapabilities();
  if (!caps.webCodecsDecode) {
    throw new MediaError(
      "MD3004_WEBCODECS_UNAVAILABLE",
      "video",
      "WebCodecs VideoDecoder is unavailable in this runtime; register a VideoCodecAdapter.",
      true,
    );
  }
  const codec = normalizeWebCodecsString(probe.videoTracks[0]?.codec ?? "avc1");
  const g = globalThis as unknown as {
    readonly VideoDecoder: {
      isConfigSupported: (cfg: {
        readonly codec: string;
        readonly codedWidth?: number;
        readonly codedHeight?: number;
      }) => Promise<{ readonly supported: boolean }>;
    };
  };
  const support = await g.VideoDecoder.isConfigSupported({
    codec,
    codedWidth: probe.width,
    codedHeight: probe.height,
  });
  if (!support.supported) {
    throw new MediaError(
      "MD3003_CODEC_UNSUPPORTED",
      "video",
      `Codec '${codec}' is not supported by WebCodecs.`,
      true,
      { codec },
    );
  }
  throw new MediaError(
    "MD3004_WEBCODECS_UNAVAILABLE",
    "video",
    "Browser WebCodecs frame extraction requires a registered VideoCodecAdapter to demux encoded chunks.",
    true,
    { codec },
  );
}

export async function accurateTrimWithAdapterOrFallback(
  input: MediaInput,
  probe: VideoProbeResult,
  options: VideoTrimOptions,
  keyframeFallback: () => Promise<VideoTrimResult>,
): Promise<VideoTrimResult> {
  if (registeredAdapter?.transcodeRange !== undefined) {
    return registeredAdapter.transcodeRange(input, probe, options);
  }
  const caps = await getVideoCapabilities();
  if (!caps.webCodecsDecode || !caps.webCodecsEncode) {
    if (options.fallbackToKeyframe === true) {
      return keyframeFallback();
    }
    throw new MediaError(
      "MD3004_WEBCODECS_UNAVAILABLE",
      "video",
      "Accurate video trim requires WebCodecs or a registered VideoCodecAdapter.",
      true,
    );
  }
  const codec = normalizeWebCodecsString(probe.videoTracks[0]?.codec ?? "avc1");
  const g = globalThis as unknown as {
    readonly VideoDecoder: {
      isConfigSupported: (cfg: {
        readonly codec: string;
      }) => Promise<{ readonly supported: boolean }>;
    };
  };
  const support = await g.VideoDecoder.isConfigSupported({ codec });
  if (!support.supported) {
    if (options.fallbackToKeyframe === true) {
      return keyframeFallback();
    }
    throw new MediaError(
      "MD3003_CODEC_UNSUPPORTED",
      "video",
      `Codec '${codec}' is unsupported for accurate trim.`,
      true,
      { codec },
    );
  }
  if (options.fallbackToKeyframe === true) {
    return keyframeFallback();
  }
  throw new MediaError(
    "MD3004_WEBCODECS_UNAVAILABLE",
    "video",
    "Accurate video trim without a registered VideoCodecAdapter requires fallbackToKeyframe: true.",
    true,
    { codec },
  );
}

export function isRawPcmOrOggAudio(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  const isRiffWave =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45;
  const isOgg =
    bytes[0] === 0x4f &&
    bytes[1] === 0x67 &&
    bytes[2] === 0x67 &&
    bytes[3] === 0x53;
  return isRiffWave || isOgg;
}

const ADTS_SAMPLE_RATES = [
  96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000,
  12_000, 11_025, 8_000, 7_350,
] as const;

function buildAdtsFrame(
  payload: Uint8Array,
  sampleRate: number,
  channels: number,
): Uint8Array {
  let srIdx = ADTS_SAMPLE_RATES.indexOf(
    sampleRate as (typeof ADTS_SAMPLE_RATES)[number],
  );
  if (srIdx < 0) srIdx = 3; // 48000 Hz fallback
  const frameLen = payload.byteLength + 7;
  const ch = Math.max(1, Math.min(7, channels));
  const out = new Uint8Array(frameLen);
  out[0] = 0xff;
  out[1] = 0xf1;
  out[2] = (1 << 6) | ((srIdx & 0x0f) << 2) | ((ch >> 2) & 0x01);
  out[3] = ((ch & 0x03) << 6) | ((frameLen >> 11) & 0x03);
  out[4] = (frameLen >> 3) & 0xff;
  out[5] = ((frameLen & 0x07) << 5) | 0x1f;
  out[6] = 0xfc;
  out.set(payload, 7);
  return out;
}

export async function encodeAudioForMp4Mux(
  audioBytes: Uint8Array,
  options?: MediaCallOptions,
): Promise<Uint8Array> {
  if (registeredAdapter?.encodeAudioToM4a !== undefined) {
    return registeredAdapter.encodeAudioToM4a(audioBytes, options);
  }
  const g = globalThis as unknown as {
    readonly AudioEncoder?: new (init: {
      readonly output: (chunk: {
        readonly byteLength: number;
        readonly copyTo: (dest: Uint8Array) => void;
      }) => void;
      readonly error: (err: unknown) => void;
    }) => {
      readonly configure: (cfg: {
        readonly codec: string;
        readonly sampleRate: number;
        readonly numberOfChannels: number;
        readonly bitrate?: number;
      }) => void;
      readonly encode: (data: unknown) => void;
      readonly flush: () => Promise<void>;
      readonly close: () => void;
    };
    readonly AudioData?: new (init: {
      readonly format: string;
      readonly sampleRate: number;
      readonly numberOfFrames: number;
      readonly numberOfChannels: number;
      readonly timestamp: number;
      readonly data: Float32Array;
    }) => { readonly close: () => void };
    readonly AudioContext?: new () => {
      readonly decodeAudioData: (buf: ArrayBuffer) => Promise<{
        readonly sampleRate: number;
        readonly numberOfChannels: number;
        readonly length: number;
        readonly getChannelData: (ch: number) => Float32Array;
      }>;
      readonly close: () => Promise<void>;
    };
  };

  if (
    typeof g.AudioEncoder !== "function" ||
    typeof g.AudioData !== "function" ||
    typeof g.AudioContext !== "function"
  ) {
    throw new MediaError(
      "MD3004_WEBCODECS_UNAVAILABLE",
      "video",
      "Assigning WAV/OGG audio requires browser WebCodecs AudioEncoder or a registered VideoCodecAdapter.encodeAudioToM4a.",
      true,
    );
  }

  const ctx = new g.AudioContext();
  try {
    const ab = new Uint8Array(audioBytes).buffer;
    const decoded = await ctx.decodeAudioData(ab);
    const totalFrames = decoded.length;
    if (totalFrames === 0) {
      throw new MediaError(
        "MD3009_AUDIO_ASSIGN_INVALID",
        "video",
        "Decoded audio buffer contains zero samples.",
        true,
      );
    }
    const chCount = Math.max(1, Math.min(2, decoded.numberOfChannels));
    const sr = decoded.sampleRate;
    const adtsChunks: Uint8Array[] = [];
    let encodeErr: unknown = null;

    const encoder = new g.AudioEncoder({
      output: (chunk) => {
        const raw = new Uint8Array(chunk.byteLength);
        chunk.copyTo(raw);
        const alreadyAdts =
          raw.byteLength >= 7 &&
          raw[0] === 0xff &&
          ((raw[1] ?? 0) & 0xf0) === 0xf0;
        adtsChunks.push(alreadyAdts ? raw : buildAdtsFrame(raw, sr, chCount));
      },
      error: (err) => {
        encodeErr = err;
      },
    });
    try {
      encoder.configure({
        codec: "mp4a.40.2",
        sampleRate: sr,
        numberOfChannels: chCount,
        bitrate: 128_000,
      });

      const planar = new Float32Array(totalFrames * chCount);
      for (let c = 0; c < chCount; c += 1) {
        planar.set(decoded.getChannelData(c), c * totalFrames);
      }
      const audioData = new g.AudioData({
        format: "f32-planar",
        sampleRate: sr,
        numberOfFrames: totalFrames,
        numberOfChannels: chCount,
        timestamp: 0,
        data: planar,
      });
      try {
        encoder.encode(audioData);
      } finally {
        audioData.close();
      }
      await encoder.flush();
    } finally {
      encoder.close();
    }
    if (encodeErr !== null) {
      throw new MediaError(
        "MD3003_CODEC_UNSUPPORTED",
        "video",
        `WebCodecs AudioEncoder failed: ${String(encodeErr)}`,
        true,
      );
    }
    const totalLen = adtsChunks.reduce((s, c) => s + c.byteLength, 0);
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const c of adtsChunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return merged;
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export async function compressVideoWithAdapterOrFallback(
  bytes: Uint8Array,
  plan: VideoCompressionPlan,
  options: CompressVideoOptions,
): Promise<VideoCompressResult> {
  if (registeredAdapter?.compressVideo !== undefined) {
    return registeredAdapter.compressVideo(bytes, plan, options);
  }
  throw new MediaError(
    "MD3004_WEBCODECS_UNAVAILABLE",
    "video",
    "Video transcoding requires a browser WebCodecs environment or a registered VideoCodecAdapter.compressVideo.",
    true,
    {
      sourceWidth: plan.sourceWidth,
      sourceHeight: plan.sourceHeight,
      targetWidth: plan.targetWidth,
      targetHeight: plan.targetHeight,
    },
  );
}
