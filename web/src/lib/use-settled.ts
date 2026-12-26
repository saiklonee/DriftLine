import { useEffect, useState } from 'react';

/** The value once it stopped changing for a moment. For questions to the API while someone
    types, so that not every letter asks one. */
export function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
