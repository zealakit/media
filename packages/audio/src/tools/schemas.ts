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
];
