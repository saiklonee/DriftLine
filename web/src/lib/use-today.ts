import { useSyncExternalStore } from 'react';
import { today } from './days';

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

/** Today's date. A page that stays open over night notices the new day. */
export function useToday() {
  return useSyncExternalStore(subscribe, () => today());
}
