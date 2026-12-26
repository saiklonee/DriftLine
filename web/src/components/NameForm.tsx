import { CheckCircleIcon } from '@phosphor-icons/react';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from './ui/Button';
import { FormError } from './ui/Messages';
import { TextField } from './ui/TextField';

type Props = {
  label: string;
  hideLabel?: boolean;
  autoComplete: 'name' | 'off';
  savedName: string;
  onSave: (name: string) => Promise<void>;
};

/** Changes the name of a person or a workspace. */
export function NameForm({ label, hideLabel, autoComplete, savedName, onSave }: Props) {
  const [name, setName] = useState(savedName);
  const save = useMutation({ mutationFn: onSave, onSuccess: (_, newName) => setName(newName) });
  const newName = name.trim();

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(newName);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <TextField
        label={label}
        hideLabel={hideLabel}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          save.reset(); // hides the last "Saved" or error
        }}
        maxLength={80}
        autoComplete={autoComplete}
        required
      />
      <FormError error={save.error} />
      <div className="flex items-center gap-3">
        <Button
          type="submit"
          isBusy={save.isPending}
          disabled={!save.isPending && (newName === '' || newName === savedName)}
        >
          {save.isPending ? 'Saving…' : 'Save name'}
        </Button>
        <p role="status">
          {save.isSuccess && (
            <span className="flex animate-fade items-center gap-1.5 text-muted">
              <CheckCircleIcon size={17} weight="fill" className="text-accent" aria-hidden />
              Saved
            </span>
          )}
        </p>
      </div>
    </form>
  );
}
