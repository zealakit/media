export class PreviewManager {
  private generationId = 0;
  private activeController: AbortController | null = null;
  private activeUrl: string | null = null;

  get currentGeneration(): number {
    return this.generationId;
  }

  get currentUrl(): string | null {
    return this.activeUrl;
  }

  beginGeneration(): {
    readonly generationId: number;
    readonly signal: AbortSignal;
  } {
    this.generationId += 1;
    if (this.activeController !== null) {
      this.activeController.abort();
    }
    this.activeController = new AbortController();
    return {
      generationId: this.generationId,
      signal: this.activeController.signal,
    };
  }

  commitUrl(generationId: number, blob: Blob): string | null {
    if (generationId !== this.generationId) {
      return null;
    }
    if (this.activeUrl !== null && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(this.activeUrl);
    }
    const nextUrl =
      typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(blob)
        : null;
    this.activeUrl = nextUrl;
    return nextUrl;
  }

  replaceUrl(url: string | null): void {
    this.generationId += 1;
    if (this.activeController !== null) {
      this.activeController.abort();
      this.activeController = null;
    }
    if (this.activeUrl !== null && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(this.activeUrl);
    }
    this.activeUrl = url;
  }

  destroy(): void {
    this.replaceUrl(null);
  }
}
