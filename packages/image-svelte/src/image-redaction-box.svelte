<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ImageRedactionRegion } from "@zealakit/media-image";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?:
      | Snippet<[{ readonly props: Record<string, unknown> }]>
      | undefined;
    readonly regions: readonly ImageRedactionRegion[];
  };

  let { asChild = false, child, regions }: Props = $props();
  let mergedProps = $derived({
    "data-slot": "image-redaction-box",
    "data-redaction-count": regions.length,
  });
</script>

{#if asChild && child}
  {@render child({ props: mergedProps })}
{:else}
  <div {...mergedProps}>
    {#each regions as reg, idx (idx)}
      {@const suffix = reg.unit === "ratio" ? "%" : "px"}
      {@const mult = reg.unit === "ratio" ? 100 : 1}
      <div
        data-slot="image-redaction-region"
        data-redaction-mode={reg.mode ?? "blur"}
        style="position:absolute;left:{reg.x * mult}{suffix};top:{reg.y * mult}{suffix};width:{reg.width * mult}{suffix};height:{reg.height * mult}{suffix};"
      ></div>
    {/each}
  </div>
{/if}
