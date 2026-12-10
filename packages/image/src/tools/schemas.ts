export type JsonSchema = Readonly<Record<string, unknown>>;

export type MediaToolDefinition = {
  readonly name: string;
  readonly description: string;
  readonly parameters: JsonSchema;
};

export const MEDIA_IMAGE_TOOL_DEFINITIONS: readonly MediaToolDefinition[] = [
  {
    name: "media_image_inspect",
    description:
      "Inspect raster image dimensions, format, color space, EXIF orientation, and metadata presence without decoding pixels.",
    parameters: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1, maxLength: 512 },
      },
    },
  },
  {
    name: "media_image_transform",
    description:
      "Crop, resize, rotate, flip, watermark, strip metadata, and convert a raster image into WebP, JPEG, PNG, or AVIF.",
    parameters: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1, maxLength: 512 },
        crop: {
          type: "object",
          additionalProperties: false,
          required: ["x", "y", "width", "height"],
          properties: {
            unit: { enum: ["px", "normalized"] },
            x: { type: "number", minimum: 0 },
            y: { type: "number", minimum: 0 },
            width: { type: "number", exclusiveMinimum: 0 },
            height: { type: "number", exclusiveMinimum: 0 },
          },
        },
        width: { type: "integer", minimum: 1, maximum: 16384 },
        height: { type: "integer", minimum: 1, maximum: 16384 },
        fit: { enum: ["cover", "contain", "inside", "exact"] },
        rotate: { type: "number", minimum: -360, maximum: 360 },
        flipHorizontal: { type: "boolean" },
        flipVertical: { type: "boolean" },
        adjustments: {
          type: "object",
          additionalProperties: false,
          properties: {
            brightness: { type: "number", minimum: -1, maximum: 1 },
            contrast: { type: "number", minimum: -1, maximum: 1 },
            saturation: { type: "number", minimum: -1, maximum: 1 },
            sharpen: { type: "number", minimum: 0, maximum: 1 },
            grayscale: { type: "boolean" },
          },
        },
        watermarkRef: { type: "string", minLength: 1, maxLength: 512 },
        format: { enum: ["webp", "jpeg", "png", "avif"] },
        quality: { type: "integer", minimum: 1, maximum: 100 },
        stripMetadata: { type: "boolean" },
        metadataUrl: { type: "string", maxLength: 1024 },
        includeBase64: { type: "boolean" },
      },
    },
  },
  {
    name: "media_image_optimize_for_ai",
    description:
      "Resize, strip metadata, and compress an image under a strict Vision-AI or OCR byte budget.",
    parameters: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1, maxLength: 512 },
        preset: {
          enum: ["vision-low", "vision-high", "ocr-document", "custom"],
        },
        maxLongEdge: { type: "integer", minimum: 64, maximum: 8192 },
        maxBytes: { type: "integer", minimum: 4096, maximum: 10485760 },
        alignMultiple: { type: "integer", minimum: 1, maximum: 64 },
        includeBase64: { type: "boolean" },
      },
    },
  },
  {
    name: "media_image_redact",
    description:
      "Blur, pixelate, or fill sensitive regions (faces, IDs, license plates) and strip all EXIF/XMP/IFD1 metadata.",
    parameters: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      additionalProperties: false,
      required: ["fileRef", "regions"],
      properties: {
        fileRef: { type: "string", minLength: 1, maxLength: 512 },
        regions: { type: "array", minLength: 1, maxLength: 64 },
        format: { enum: ["webp", "jpeg", "png"] },
        quality: { type: "integer", minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: "media_image_composite_grid",
    description:
      "Composite multiple images into a single Vision-AI inspection contact-sheet grid.",
    parameters: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      additionalProperties: false,
      required: ["fileRefs"],
      properties: {
        fileRefs: { type: "array", minLength: 1, maxLength: 16 },
        columns: { type: "integer", minimum: 1, maximum: 16 },
        gapPx: { type: "integer", minimum: 0, maximum: 256 },
        tileWidthPx: { type: "integer", minimum: 32, maximum: 4096 },
        tileHeightPx: { type: "integer", minimum: 32, maximum: 4096 },
        format: { enum: ["webp", "jpeg", "png"] },
        quality: { type: "integer", minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: "media_image_analyze",
    description:
      "Extract dominant color palette, ThumbHash/LQIP placeholder, and dhash64/phash64 perceptual fingerprints.",
    parameters: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        paletteMaxColors: { type: "integer", minimum: 1, maximum: 16 },
        placeholderKind: { enum: ["thumbhash", "lqip", "both"] },
        fingerprints: { type: "boolean" },
      },
    },
  },
  {
    name: "media_image_rasterize_svg",
    description:
      "Safely validate and rasterize a static SVG vector file into WebP, PNG, or JPEG.",
    parameters: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        width: { type: "integer", minimum: 1, maximum: 8192 },
        height: { type: "integer", minimum: 1, maximum: 8192 },
        scale: { type: "number", minimum: 0.1, maximum: 16 },
        format: { enum: ["webp", "png", "jpeg"] },
        quality: { type: "integer", minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: "media_image_compress",
    description:
      "Downscale-only image compression using presets or maxWidth/maxHeight/maxBytes without upscaling.",
    parameters: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      additionalProperties: false,
      required: ["fileRef"],
      properties: {
        fileRef: { type: "string", minLength: 1 },
        preset: {
          enum: [
            "web-low",
            "web-medium",
            "web-high",
            "thumbnail",
            "archive",
            "custom",
          ],
        },
        maxWidth: { type: "integer", minimum: 1, maximum: 16384 },
        maxHeight: { type: "integer", minimum: 1, maximum: 16384 },
        quality: { type: "integer", minimum: 1, maximum: 100 },
        format: { enum: ["jpeg", "png", "webp"] },
        maxBytes: { type: "integer", minimum: 1024 },
        keepOriginalIfSmaller: { type: "boolean" },
        stripMetadata: { type: "boolean" },
      },
    },
  },
];
