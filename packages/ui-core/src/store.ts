export type SubscribableStore<T> = {
  readonly getSnapshot: () => T;
  readonly setState: (updater: T | ((prev: T) => T)) => void;
  readonly subscribe: (listener: (state: T) => void) => () => void;
};

export function createSubscribableStore<T>(initial: T): SubscribableStore<T> {
  let current = initial;
  const listeners = new Set<(state: T) => void>();

  return {
    getSnapshot(): T {
      return current;
    },
    setState(updater: T | ((prev: T) => T)): void {
      const next =
        typeof updater === "function"
          ? (updater as (prev: T) => T)(current)
          : updater;
      if (Object.is(next, current)) {
        return;
      }
      current = next;
      for (const listener of listeners) {
        listener(current);
      }
    },
    subscribe(listener: (state: T) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
