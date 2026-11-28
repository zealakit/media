import {
  MediaError,
  type ExtractFramesOptions,
  type ExtractedFrame,
  type MediaInput,
  type VideoCapabilities,
  type VideoCodecAdapter,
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
  return [];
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
  return keyframeFallback();
}
