<script lang="ts">
  import { onDestroy, onMount, type Snippet } from "svelte";
  import { createAudioController } from "@zealakit/media-ui-core";

  import { setAudioContext } from "./context.js";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly durationMs?: number | undefined;
    readonly trimStartMs?: number | undefined;
    readonly trimEndMs?: number | undefined;
    readonly dir?: "ltr" | "rtl" | undefined;
    readonly child?: Snippet<[{ readonly props: Record<string, unknown> }]> | undefined;
    readonly children?: Snippet | undefined;
  };

  let {
    asChild = false,
    durationMs = 10000,
    trimStartMs = 0,
    trimEndMs = 10000,
    dir,
    child,
    children,
  }: Props = $props();
  let rootEl = $state<HTMLElement | null>(null);
  const controller = createAudioController({ durationMs, trimStartMs, trimEndMs });
  let status = $state(controller.store.getSnapshot().status);
  let unbind: (() => void) | null = null;
  const unsub = controller.store.subscribe(() => {
    status = controller.store.getSnapshot().status;
  });

  setAudioContext({
    controller,
    getWaveformElement: () =>
      (rootEl?.querySelector('[data-slot="audio-waveform"]') as HTMLElement | null) ?? rootEl,
  });

  onMount(() => {
    if (rootEl !== null) unbind = controller.bindRegion(rootEl);
  });
  onDestroy(() => {
    unsub();
    unbind?.();
    controller.destroy();
  });

  const slotProps = $derived({
    "data-slot": "audio-root",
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
