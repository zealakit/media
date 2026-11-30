<script lang="ts">
  import type { Snippet } from "svelte";
  import type { SpeakerHint } from "@zealakit/media-audio";

  type Props = {
    readonly asChild?: boolean | undefined;
    readonly child?: Snippet<[{ readonly props: Record<string, unknown> }]> | undefined;
    readonly children?: Snippet | undefined;
    readonly speakerHints?: readonly SpeakerHint[] | undefined;
    readonly durationMs?: number | undefined;
  };

  let {
    asChild = false,
    child,
    children,
    speakerHints = [],
    durationMs = 0,
  }: Props = $props();
  let dur = $derived(Math.max(1, durationMs));
  const slotProps = { "data-slot": "audio-waveform" };
</script>

{#if asChild && child}
  {@render child({ props: slotProps })}
{:else}
  <div {...slotProps}>
    {#if children}
      {@render children()}
    {:else}
      {#each speakerHints as hint (`${hint.speakerId}-${hint.startMs}`)}
        <div
          data-slot="audio-speaker-turn"
          data-speaker-turn={hint.speakerId}
          style="position:absolute;left:{(hint.startMs / dur) * 100}%;width:{Math.max(0, ((hint.endMs - hint.startMs) / dur) * 100)}%;"
        ></div>
      {/each}
    {/if}
  </div>
{/if}
