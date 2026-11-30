<script lang="ts">
  import type { Snippet } from "svelte";
  import type { VideoChapterMarker } from "@zealakit/media-ui-core";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?:
      | Snippet<[{ readonly props: Record<string, unknown> }]>
      | undefined;
    readonly chapters: readonly VideoChapterMarker[];
    readonly activeChapterIndex?: number | undefined;
    readonly onSelect?: ((index: number) => void) | undefined;
  };

  let {
    asChild = false,
    child,
    chapters,
    activeChapterIndex = -1,
    onSelect,
  }: Props = $props();

  let mergedProps = $derived({
    role: "group",
    "aria-label": "Video chapters",
    "data-slot": "video-chapter-markers",
    "data-chapter-count": chapters.length,
  });
</script>

{#if asChild && child}
  {@render child({ props: mergedProps })}
{:else}
  <div {...mergedProps}>
    {#each chapters as ch, idx (ch.index)}
      <button
        type="button"
        data-slot="video-chapter-marker"
        data-chapter-active={activeChapterIndex === idx ? "true" : "false"}
        onclick={() => onSelect?.(idx)}
      >
        {ch.title}
      </button>
    {/each}
  </div>
{/if}
