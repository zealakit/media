<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AudioSegmentNavItem } from "@zealakit/media-ui-core";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?:
      | Snippet<[{ readonly props: Record<string, unknown> }]>
      | undefined;
    readonly segments: readonly AudioSegmentNavItem[];
    readonly activeSegmentIndex?: number | undefined;
    readonly onSelect?: ((index: number) => void) | undefined;
  };

  let {
    asChild = false,
    child,
    segments,
    activeSegmentIndex = -1,
    onSelect,
  }: Props = $props();

  let mergedProps = $derived({
    role: "group",
    "aria-label": "Audio segments",
    "data-slot": "audio-segment-nav",
    "data-segment-count": segments.length,
  });
</script>

{#if asChild && child}
  {@render child({ props: mergedProps })}
{:else}
  <div {...mergedProps}>
    {#each segments as seg, idx (seg.index)}
      <button
        type="button"
        data-slot="audio-segment-item"
        data-segment-kind={seg.kind}
        data-active={activeSegmentIndex === idx ? "true" : "false"}
        onclick={() => onSelect?.(idx)}
      >
        {seg.kind}
      </button>
    {/each}
  </div>
{/if}
