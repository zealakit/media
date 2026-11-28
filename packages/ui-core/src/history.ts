export type HistoryState<T> = {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
};

export type HistoryStack<T> = {
  readonly getState: () => HistoryState<T>;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  readonly commit: (next: T) => HistoryState<T>;
  readonly undo: () => T | null;
  readonly redo: () => T | null;
  readonly reset: (initial: T) => void;
};

export function createHistoryStack<T>(
  initial: T,
  maxEntries = 50,
): HistoryStack<T> {
  let state: HistoryState<T> = {
    past: [],
    present: initial,
    future: [],
  };

  return {
    getState(): HistoryState<T> {
      return state;
    },
    canUndo(): boolean {
      return state.past.length > 0;
    },
    canRedo(): boolean {
      return state.future.length > 0;
    },
    commit(next: T): HistoryState<T> {
      if (Object.is(next, state.present)) {
        return state;
      }
      const nextPast = [...state.past, state.present];
      if (nextPast.length > maxEntries) {
        nextPast.shift();
      }
      state = {
        past: nextPast,
        present: next,
        future: [],
      };
      return state;
    },
    undo(): T | null {
      if (state.past.length === 0) {
        return null;
      }
      const prev = state.past[state.past.length - 1];
      if (prev === undefined) {
        return null;
      }
      state = {
        past: state.past.slice(0, -1),
        present: prev,
        future: [state.present, ...state.future],
      };
      return prev;
    },
    redo(): T | null {
      if (state.future.length === 0) {
        return null;
      }
      const next = state.future[0];
      if (next === undefined) {
        return null;
      }
      state = {
        past: [...state.past, state.present],
        present: next,
        future: state.future.slice(1),
      };
      return next;
    },
    reset(value: T): void {
      state = { past: [], present: value, future: [] };
    },
  };
}
