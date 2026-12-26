import { useSyncExternalStore } from 'react';

// Small things that this browser remembers, such as what you have read. Everything on
// the screen that depends on them changes at once.

const listeners = new Set<() => void>();

export function remember(key: string, value: string) {
  localStorage.setItem(key, value);
  for (const listener of listeners) listener();
}

export function forget(key: string) {
  localStorage.removeItem(key);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // This event only comes from other tabs.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** The remembered values, in the same order as the keys. */
export function useRemembered(keys: string[]): (string | null)[] {
  // As one text, because React compares the old and the new value with ===.
  const values = useSyncExternalStore(subscribe, () =>
    JSON.stringify(keys.map((key) => localStorage.getItem(key))),
  );
  return JSON.parse(values);
}
