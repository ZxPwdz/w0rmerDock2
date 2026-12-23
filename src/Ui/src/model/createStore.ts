import { useSyncExternalStore } from 'react';

/** Shared state that anything may read or change. Only components that use the part that changed draw again. */
export function createStore<T extends object>(state: T) {
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    get: () => state,
    set: (change: Partial<T>) => {
      state = { ...state, ...change };
      listeners.forEach((l) => l());
    },
    use: <S,>(pick: (state: T) => S): S => useSyncExternalStore(subscribe, () => pick(state)),
  };
}
