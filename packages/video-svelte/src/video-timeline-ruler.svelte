<script lang="ts">
  import type { Snippet } from "svelte";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?:
      | Snippet<[{ readonly props: Record<string, unknown> }]>
      | undefined;
    readonly durationMs?: number | undefined;
    readonly stepMs?: number | undefined;
  };

  let { asChild = false, child, durationMs = 0, stepMs = 1000 }: Props = $props();
  let mergedProps = $derived({
    role: "presentation",
    "data-slot": "video-timeline-ruler",
    "data-duration-ms": durationMs,
    style: `--media-ruler-step:${stepMs}ms;`,
  });
</script>

{#if asChild && child}
  {@render child({ props: mergedProps })}
{:else}
  <div {...mergedProps}></div>
{/if}
