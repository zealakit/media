import { probeAudio } from "@zealakit/media-audio";
import { AUDIO_TOOL_DEFINITIONS } from "@zealakit/media-audio/tools";
import { MEDIA_IMAGE_TOOL_DEFINITIONS } from "@zealakit/media-image/tools";
import { VIDEO_TOOL_DEFINITIONS } from "@zealakit/media-video/tools";

function buildSilentWav(sampleRate = 16000, durationMs = 250): Uint8Array {
  const numSamples = Math.floor((sampleRate * durationMs) / 1000);
  const dataBytes = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1)
      view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);
  return new Uint8Array(buf);
}

const toolNames = [
  ...MEDIA_IMAGE_TOOL_DEFINITIONS,
  ...VIDEO_TOOL_DEFINITIONS,
  ...AUDIO_TOOL_DEFINITIONS,
].map((t) => t.name);

const wav = buildSilentWav();
const audioProbe = await probeAudio(wav);
console.log(JSON.stringify({ tools: toolNames, audioProbe }, null, 2));
