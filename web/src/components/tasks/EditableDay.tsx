import { useState } from 'react';
import { DayField } from '../ui/DayField';

type Props = {
  label: string;
  saved: string | null;
  onSave: (day: string | null) => void;
  className?: string;
};

/** A date that saves as soon as it is complete. */
export function EditableDay({ label, saved, onSave, className }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <DayField
      label={label}
      value={draft ?? saved ?? ''}
      onChange={(event) => {
        const { value, validity } = event.target;
        // While you type 2027, the browser reports the years 2, 20 and 202 first.
        if (!validity.valid) return setDraft(value);
        setDraft(null);
        if (value !== (saved ?? '')) onSave(value || null);
      }}
      onBlur={() => setDraft(null)}
      className={className}
    />
  );
}
