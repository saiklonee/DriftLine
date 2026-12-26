import type { ComponentProps } from 'react';
import { TextField } from './TextField';

/** A date without a time, with the browser's own calendar. The value is
    "2027-01-31", or "" when it is empty. The API has the same limits. */
export function DayField(props: Omit<ComponentProps<typeof TextField>, 'type' | 'min' | 'max'>) {
  return <TextField type="date" min="2000-01-01" max="2099-12-31" {...props} />;
}
