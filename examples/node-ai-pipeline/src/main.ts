import { AUDIO_TOOL_DEFINITIONS } from "@zealakit/media-audio/tools";
import { MEDIA_IMAGE_TOOL_DEFINITIONS } from "@zealakit/media-image/tools";
import { VIDEO_TOOL_DEFINITIONS } from "@zealakit/media-video/tools";

export function listAllMediaAiTools(): readonly string[] {
  return [
    ...MEDIA_IMAGE_TOOL_DEFINITIONS,
    ...VIDEO_TOOL_DEFINITIONS,
    ...AUDIO_TOOL_DEFINITIONS,
  ].map((t) => t.name);
}
