<script lang="ts">
  import { onDestroy, onMount, type Snippet } from "svelte";

  import { getAudioContext } from "./context.js";

  type Props = {
    readonly side: "start" | "end";
    readonly asChild?: boolean | undefined;
    readonly child?: Snippet<[{ readonly props: Record<string, unknown> }]> | undefined;
    readonly children?: Snippet | undefined;
  };

  let { side, asChild = false, child, children }: Props = $props();
  const { controller, getWaveformElement } = getAudioContext();
  let el = $state<HTMLElement | null>(null);
  let snap = $state(controller.store.getSnapshot());
  let unbind: (() => void) | null = null;
  const unsub = controller.store.subscribe(() => {
    snap = controller.store.getSnapshot();
  });

  onMount(() => {
    if (el !== null) {
      unbind = controller.bindTrimHandle(el, side, () => {
        const r = getWaveformElement()?.getBoundingClientRect();
        return { left: r?.left ?? 0, width: r && r.width > 0 ? r.width : 100 };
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
    "data-slot": "audio-trim-handle",
    "data-side": side,
    "aria-label": `Trim ${side}`,
    "aria-valuemin": side === "start" ? 0 : snap.trimStartMs,
    "aria-valuemax": side === "start" ? snap.trimEndMs : snap.durationMs,
    "aria-valuenow": side === "start" ? snap.trimStartMs : snap.trimEndMs,
    style: `left: ${((side === "start" ? snap.trimStartMs : snap.trimEndMs) / Math.max(1, snap.durationMs)) * 100}%`,
  });
</script>

{#if asChild && child}
  {@render child({ props: slotProps })}
{:else}
  <button bind:this={el} {...slotProps}>
    {@render children?.()}
  </button>
{/if}
