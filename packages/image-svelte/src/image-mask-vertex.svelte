<script lang="ts">
  import type { Snippet } from "svelte";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?:
      | Snippet<[{ readonly props: Record<string, unknown> }]>
      | undefined;
    readonly maskId: string;
    readonly vertexIndex: number;
    readonly x: number;
    readonly y: number;
  };

  let { asChild = false, child, maskId, vertexIndex, x, y }: Props = $props();

  let mergedProps = $derived({
    role: "slider",
    tabindex: 0,
    "aria-label": `Mask ${maskId} vertex ${vertexIndex + 1}`,
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    "aria-valuenow": Math.round(x * 100),
    "data-slot": "image-mask-vertex",
    "data-mask-id": maskId,
    "data-vertex-index": vertexIndex,
    style: `position:absolute;left:${x * 100}%;top:${y * 100}%;`,
  });
</script>

{#if asChild && child}
  {@render child({ props: mergedProps })}
{:else}
  <div {...mergedProps}></div>
{/if}
