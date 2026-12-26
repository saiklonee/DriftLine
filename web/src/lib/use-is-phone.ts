import { useSyncExternalStore } from 'react';

const phone = window.matchMedia('(max-width: 767px)'); // below Tailwind's `md`

function subscribe(onChange: () => void) {
  phone.addEventListener('change', onChange);
  return () => phone.removeEventListener('change', onChange);
}

export function useIsPhone() {
  return useSyncExternalStore(subscribe, () => phone.matches);
}
