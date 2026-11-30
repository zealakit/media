<script lang="ts">
  import type { Snippet } from "svelte";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?:
      | Snippet<[{ readonly props: Record<string, unknown> }]>
      | undefined;
    readonly currentTimeMs?: number | undefined;
    readonly durationMs?: number | undefined;
    readonly dragging?: boolean | undefined;
  };

  let {
    asChild = false,
    child,
    currentTimeMs = 0,
    durationMs = 0,
    dragging = false,
  }: Props = $props();

  let pct = $derived(
    durationMs > 0
      ? Math.max(0, Math.min(100, (currentTimeMs / durationMs) * 100))
      : 0,
  );
  let mergedProps = $derived({
    role: "slider",
    tabindex: 0,
    "aria-label": "Video playhead scrubber",
    "aria-valuemin": 0,
    "aria-valuemax": Math.round(durationMs),
    "aria-valuenow": Math.round(currentTimeMs),
    "data-slot": "video-scrubber",
    "data-dragging": dragging ? "true" : "false",
    style: `--media-playhead:${pct}%;`,
  });
</script>

{#if asChild && child}
  {@render child({ props: mergedProps })}
{:else}
  <div {...mergedProps}></div>
{/if}
