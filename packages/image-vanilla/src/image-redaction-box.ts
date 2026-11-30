import type { ImageRedactionRegion } from "@zealakit/media-image";

export type ImageVanillaRedactionOptions = {
  readonly regions: readonly ImageRedactionRegion[];
};

export function attachImageRedactionBox(
  container: HTMLElement,
  options: ImageVanillaRedactionOptions,
): () => void {
  container.setAttribute("data-slot", "image-redaction-box");
  container.setAttribute(
    "data-redaction-count",
    String(options.regions.length),
  );
  const created: HTMLElement[] = [];
  for (const reg of options.regions) {
    const el = container.ownerDocument.createElement("div");
    el.setAttribute("data-slot", "image-redaction-region");
    el.setAttribute("data-redaction-mode", reg.mode ?? "blur");
    const suffix = reg.unit === "ratio" ? "%" : "px";
    const mult = reg.unit === "ratio" ? 100 : 1;
    el.style.setProperty("position", "absolute");
    el.style.setProperty("left", `${reg.x * mult}${suffix}`);
    el.style.setProperty("top", `${reg.y * mult}${suffix}`);
    el.style.setProperty("width", `${reg.width * mult}${suffix}`);
    el.style.setProperty("height", `${reg.height * mult}${suffix}`);
    container.appendChild(el);
    created.push(el);
  }
  return () => {
    for (const el of created) {
      el.remove();
    }
  };
}
