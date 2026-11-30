<script lang="ts">
  import { onDestroy, onMount, type Snippet } from "svelte";
  import type { CropHandleId } from "@zealakit/media-ui-core";

  import { getImageContext } from "./context.js";

  type Props = {
    readonly handle: CropHandleId;
    readonly asChild?: boolean | undefined;
    readonly child?: Snippet<[{ readonly props: Record<string, unknown> }]> | undefined;
    readonly children?: Snippet | undefined;
  };

  let { handle, asChild = false, child, children }: Props = $props();
  const { controller, getRootElement } = getImageContext();
  let el = $state<HTMLElement | null>(null);
  let snap = $state(controller.store.getSnapshot());
  let unbind: (() => void) | null = null;
  const unsub = controller.store.subscribe(() => {
    snap = controller.store.getSnapshot();
  });

  onMount(() => {
    if (el !== null) {
      unbind = controller.bindCropHandle(el, handle, () => {
        const r = getRootElement()?.getBoundingClientRect();
        return {
          left: r?.left ?? 0,
          top: r?.top ?? 0,
          width: r && r.width > 0 ? r.width : 100,
          height: r && r.height > 0 ? r.height : 100,
        };
      });
    }
  });
  onDestroy(() => {
    unsub();
    unbind?.();
  });

  const slotProps = $derived({
    type: "button" as const,
    role: "slider",
    tabindex: 0,
    "data-slot": "image-crop-handle",
    "data-handle": handle,
    "aria-label": `Crop handle ${handle}`,
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    "aria-valuenow": Math.round(snap.crop.width * 100),
  });
</script>

{#if asChild && child}
  {@render child({ props: slotProps })}
{:else}
  <button bind:this={el} {...slotProps}>
    {@render children?.()}
  </button>
{/if}
