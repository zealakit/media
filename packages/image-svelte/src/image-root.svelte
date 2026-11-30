<script lang="ts">
  import { onDestroy, onMount, type Snippet } from "svelte";
  import { createImageController } from "@zealakit/media-ui-core";

  import { setImageContext } from "./context.js";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly aspectRatio?: number | null | undefined;
    readonly dir?: "ltr" | "rtl" | undefined;
    readonly child?: Snippet<[{ readonly props: Record<string, unknown> }]> | undefined;
    readonly children?: Snippet | undefined;
  };

  let { asChild = false, aspectRatio = null, dir, child, children }: Props = $props();
  let rootEl = $state<HTMLElement | null>(null);
  const controller = createImageController({ aspectRatio });
  let status = $state(controller.store.getSnapshot().status);
  let unbind: (() => void) | null = null;
  const unsub = controller.store.subscribe(() => {
    status = controller.store.getSnapshot().status;
  });

  setImageContext({
    controller,
    getRootElement: () => rootEl,
  });

  onMount(() => {
    if (rootEl !== null) {
      const img = rootEl.querySelector("img");
      if (img !== null) img.setAttribute("draggable", "false");
      unbind = controller.bindRegion(rootEl);
    }
  });

  onDestroy(() => {
    unsub();
    unbind?.();
    controller.destroy();
  });

  const slotProps = $derived({
    "data-slot": "image-root",
    "data-state": status,
    role: "region",
    dir,
  });
</script>

{#if asChild && child}
  {@render child({ props: slotProps })}
{:else}
  <div bind:this={rootEl} {...slotProps}>
    {@render children?.()}
  </div>
{/if}
