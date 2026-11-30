<script lang="ts">
  import { onDestroy, type Snippet } from "svelte";

  import { getImageContext } from "./context.js";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?: Snippet<[{ readonly props: Record<string, unknown> }]> | undefined;
    readonly children?: Snippet | undefined;
  };

  let { asChild = false, child, children }: Props = $props();
  const { controller } = getImageContext();
  let snap = $state(controller.store.getSnapshot());
  const unsub = controller.store.subscribe(() => {
    snap = controller.store.getSnapshot();
  });
  onDestroy(unsub);

  const slotProps = $derived({
    "data-slot": "image-crop-box",
    "data-aspect-locked": snap.aspectRatio !== null ? "true" : "false",
    style: `left:${snap.crop.x * 100}%;top:${snap.crop.y * 100}%;width:${snap.crop.width * 100}%;height:${snap.crop.height * 100}%`,
  });
</script>

{#if asChild && child}
  {@render child({ props: slotProps })}
{:else}
  <div {...slotProps}>
    {@render children?.()}
  </div>
{/if}
