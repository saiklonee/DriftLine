import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from './ui/Button';
import { DayField } from './ui/DayField';
import { FormError, SavedNote } from './ui/Messages';

type Props = {
  savedDay: string | null;
  /** Gets null when the date is removed. */
  onSave: (day: string | null) => Promise<void>;
};

export function DueDateForm({ savedDay, onSave }: Props) {
  const [day, setDay] = useState(savedDay ?? '');
  const save = useMutation({
    mutationFn: onSave,
    onSuccess: (_, newDay) => setDay(newDay ?? ''),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(day || null);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <DayField
        label="Due date"
        hideLabel
        value={day}
        onChange={(event) => {
          setDay(event.target.value);
          save.reset(); // hides the last "Saved" or error
        }}
        className="sm:max-w-52"
      />
      <FormError error={save.error} />
      <div className="flex items-center gap-2">
        <Button
          type="submit"
          isBusy={save.isPending}
          disabled={!save.isPending && day === (savedDay ?? '')}
        >
          {save.isPending ? 'Saving…' : 'Save date'}
        </Button>
        {savedDay && (
          <Button look="ghost" disabled={save.isPending} onClick={() => save.mutate(null)}>
            Remove date
          </Button>
        )}
        <SavedNote show={save.isSuccess} />
      </div>
    </form>
  );
}
