export type JsonSchema = Readonly<Record<string, unknown>>;

export type MediaToolDefinition = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
};

export const AUDIO_TOOL_DEFINITIONS: readonly MediaToolDefinition[] = [
  {
    name: "media_audio_inspect",
    description:
      "Inspect audio format, codec, duration, sample rate, channels, and bitrate.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
      },
    },
  },
  {
    name: "media_audio_convert",
    description:
      "Convert audio between WAV, OGG, and MP3 (with adapter) and optionally slice range.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef", "format"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        format: { type: "string", enum: ["wav", "ogg", "mp3"] },
        sampleRate: { type: "integer", minimum: 8000, maximum: 192000 },
        channels: { type: "integer", enum: [1, 2] },
        startMs: { type: "number", minimum: 0 },
        endMs: { type: "number", exclusiveMinimum: 0 },
      },
    },
  },
  {
    name: "media_audio_trim_silence",
    description:
      "Detect and remove or clamp silence segments in an audio recording.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        thresholdDb: { type: "number", minimum: -90, maximum: 0 },
        minSilenceDurationMs: { type: "integer", minimum: 50, maximum: 60000 },
        mode: { type: "string", enum: ["edges", "all"] },
        maxInternalSilenceMs: { type: "integer", minimum: 0, maximum: 60000 },
        format: { type: "string", enum: ["wav", "ogg", "mp3"] },
      },
    },
  },
  {
    name: "media_audio_split_for_stt",
    description:
      "Split long audio at silence valleys into Whisper/STT-ready chunks respecting max duration and byte limits.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        format: { type: "string", enum: ["wav", "ogg", "mp3"] },
        sampleRate: { type: "integer", minimum: 8000, maximum: 192000 },
        maxChunkDurationMs: {
          type: "integer",
          minimum: 1000,
          maximum: 3600000,
        },
        maxChunkBytes: { type: "integer", minimum: 1024, maximum: 104857600 },
      },
    },
  },
  {
    name: "media_audio_normalize",
    description:
      "Measure EBU R128 loudness and normalize audio with optional high-pass, low-pass, and noise gate filtering.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        targetLufs: { type: "number", minimum: -40, maximum: -5 },
        truePeakLimitDb: { type: "number", minimum: -12, maximum: 0 },
        highPassHz: { type: "number", minimum: 10, maximum: 2000 },
        lowPassHz: { type: "number", minimum: 200, maximum: 20000 },
        noiseGateDb: { type: "number", minimum: -90, maximum: -10 },
        format: { type: "string", enum: ["wav", "ogg"] },
      },
    },
  },
  {
    name: "media_audio_speaker_hints",
    description:
      "Detect acoustic speaker-turn hints (pitch/energy shifts) to assist downstream STT diarization.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        minTurnMs: { type: "number", minimum: 100, maximum: 10000 },
        sensitivity: { type: "number", minimum: 0.1, maximum: 1 },
      },
    },
  },
  {
    name: "media_audio_enhance_speech",
    description:
      "Level per-segment speech loudness, apply soft-knee speech compression, noise gating, and true-peak limiting for STT.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        targetLufs: { type: "number", minimum: -40, maximum: -5 },
        maxSegmentGainDb: { type: "number", minimum: 0, maximum: 36 },
        maxTruePeakDbtp: { type: "number", minimum: -12, maximum: 0 },
        format: { type: "string", enum: ["wav", "ogg"] },
        sampleRate: { type: "integer", minimum: 8000, maximum: 192000 },
      },
    },
  },
  {
    name: "media_audio_analyze_segments",
    description:
      "Segment audio into speech/silence regions with EBU R128 loudness, SNR, and speaker pitch cluster hints.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        thresholdDb: { type: "number", minimum: -80, maximum: -5 },
        minSilenceDurationMs: { type: "number", minimum: 50, maximum: 10000 },
        minTurnMs: { type: "number", minimum: 100, maximum: 10000 },
      },
    },
  },
  {
    name: "media_audio_compress",
    description:
      "Downscale-only audio compression (downsample, mono downmix, 8/16-bit WAV) that never upsamples or inflates channels/bitrate.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        preset: {
          enum: [
            "voice-low",
            "voice-standard",
            "music-medium",
            "archive",
            "custom",
          ],
        },
        format: { type: "string", enum: ["wav", "ogg"] },
        targetSampleRate: { type: "integer", minimum: 8000, maximum: 192000 },
        targetChannels: { type: "integer", minimum: 1, maximum: 2 },
        bitDepth: { type: "integer", enum: [8, 16] },
        targetBitrateKbps: { type: "integer", minimum: 16, maximum: 1411 },
        keepOriginalIfSmaller: { type: "boolean" },
      },
    },
  },
];
