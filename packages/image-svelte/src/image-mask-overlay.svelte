<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ImageCompareMode, ImageMaskRegion } from "@zealakit/media-ui-core";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?:
      | Snippet<[{ readonly props: Record<string, unknown> }]>
      | undefined;
    readonly masks: readonly ImageMaskRegion[];
    readonly selectedMaskId?: string | null | undefined;
    readonly compareMode?: ImageCompareMode | undefined;
  };

  let {
    asChild = false,
    child,
    masks,
    selectedMaskId = null,
    compareMode = "split",
  }: Props = $props();

  let mergedProps = $derived({
    role: "group",
    "data-slot": "image-mask-overlay",
    "data-mask-count": masks.length,
    "data-compare-mode": compareMode,
  });
</script>

{#if asChild && child}
  {@render child({ props: mergedProps })}
{:else}
  <div {...mergedProps}>
    {#each masks as mask (mask.id)}
      <div
        data-slot="image-mask-region"
        data-shape={mask.shape}
        data-mode={mask.mode}
        data-selected={selectedMaskId === mask.id ? "true" : "false"}
      ></div>
    {/each}
  </div>
{/if}
