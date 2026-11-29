<script lang="ts">
  import { onDestroy, onMount, type Snippet } from "svelte";

  import { getImageContext } from "./context.js";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?: Snippet<[{ readonly props: Record<string, unknown> }]> | undefined;
    readonly children?: Snippet | undefined;
  };

  let { asChild = false, child, children }: Props = $props();
  const { controller, getRootElement } = getImageContext();
  let el = $state<HTMLElement | null>(null);
  let snap = $state(controller.store.getSnapshot());
  let unbind: (() => void) | null = null;
  const unsub = controller.store.subscribe(() => {
    snap = controller.store.getSnapshot();
  });

  onMount(() => {
    if (el !== null) {
      unbind = controller.bindCompareHandle(el, () => {
        const r = getRootElement()?.getBoundingClientRect();
        return { left: r?.left ?? 0, width: r && r.width > 0 ? r.width : 100 };
      });
    }
  });
  onDestroy(() => {
    unsub();
    unbind?.();
  });

  const slotProps = $derived({
    role: "separator",
    tabindex: 0,
    "data-slot": "image-compare-handle",
    "aria-label": "Compare split",
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    "aria-valuenow": Math.round(snap.comparePosition),
    style: `left: ${snap.comparePosition}%`,
  });
</script>

{#if asChild && child}
  {@render child({ props: slotProps })}
{:else}
  <div bind:this={el} {...slotProps}>
    {@render children?.()}
  </div>
{/if}
