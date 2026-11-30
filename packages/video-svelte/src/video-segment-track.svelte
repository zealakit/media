<script lang="ts">
  import type { Snippet } from "svelte";
  import type { VideoTimeSegment } from "@zealakit/media-video";

  type SegmentItem = VideoTimeSegment & {
    readonly kept?: boolean | undefined;
  };

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?:
      | Snippet<[{ readonly props: Record<string, unknown> }]>
      | undefined;
    readonly segments: readonly SegmentItem[];
    readonly durationMs: number;
  };

  let { asChild = false, child, segments, durationMs }: Props = $props();
  let dur = $derived(Math.max(1, durationMs));
  let mergedProps = $derived({
    "data-slot": "video-segment-track",
    "data-segment-count": segments.length,
  });
</script>

{#if asChild && child}
  {@render child({ props: mergedProps })}
{:else}
  <div {...mergedProps}>
    {#each segments as seg (`${seg.startMs}-${seg.endMs}`)}
      <div
        data-slot="video-segment-item"
        data-segment-kept={String(seg.kept ?? true)}
        style="position:absolute;left:{(seg.startMs / dur) * 100}%;width:{Math.max(0, ((seg.endMs - seg.startMs) / dur) * 100)}%;"
      ></div>
    {/each}
  </div>
{/if}
