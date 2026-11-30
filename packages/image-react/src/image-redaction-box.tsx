"use client";

import type { HTMLAttributes, ReactNode } from "react";
import type { ImageRedactionRegion } from "@zealakit/media-image";

import { Slot } from "./as-child.js";

export type ImageRedactionBoxProps = HTMLAttributes<HTMLDivElement> & {
  readonly asChild?: boolean | undefined;
  readonly regions: readonly ImageRedactionRegion[];
  readonly children?: ReactNode | undefined;
};

export function ImageRedactionBox({
  asChild,
  regions,
  children,
  ...rest
}: ImageRedactionBoxProps) {
  return (
    <Slot
      {...rest}
      asChild={asChild}
      defaultTag="div"
      data-slot="image-redaction-box"
      data-redaction-count={regions.length}
    >
      {children ??
        regions.map((reg) => {
          const suffix = reg.unit === "ratio" ? "%" : "px";
          const mult = reg.unit === "ratio" ? 100 : 1;
          return (
            <div
              key={`${reg.unit ?? "px"}-${reg.x}-${reg.y}-${reg.width}-${reg.height}-${reg.mode ?? "blur"}`}
              data-slot="image-redaction-region"
              data-redaction-mode={reg.mode ?? "blur"}
              style={{
                position: "absolute",
                left: `${reg.x * mult}${suffix}`,
                top: `${reg.y * mult}${suffix}`,
                width: `${reg.width * mult}${suffix}`,
                height: `${reg.height * mult}${suffix}`,
              }}
            />
          );
        })}
    </Slot>
  );
}
