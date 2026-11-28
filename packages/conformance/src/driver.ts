export type MountedAdapter = {
  readonly root: HTMLElement;
  readonly unmount: () => void;
};

export type MediaAdapterDriver = {
  readonly name: "vanilla" | "react" | "vue" | "svelte";
  readonly mountImage: (opts?: {
    readonly dir?: "ltr" | "rtl" | undefined;
    readonly aspectRatio?: number | null | undefined;
  }) => Promise<MountedAdapter>;
  readonly mountVideo: (opts?: {
    readonly dir?: "ltr" | "rtl" | undefined;
  }) => Promise<MountedAdapter>;
  readonly mountAudio: (opts?: {
    readonly dir?: "ltr" | "rtl" | undefined;
  }) => Promise<MountedAdapter>;
};
