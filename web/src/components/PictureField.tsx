import { useMutation } from '@tanstack/react-query';
import { useRef, type ChangeEvent, type ReactNode } from 'react';
import { toSmallImage } from '../lib/small-image';
import { Button } from './ui/Button';
import { FormError } from './ui/Messages';

type Props = {
  /** What the picture is, such as "photo". Used in the buttons. */
  name: string;
  /** What it looks like now. */
  picture: ReactNode;
  isSet: boolean;
  fit: 'crop' | 'whole';
  /** Gets null when the picture is removed. */
  onSave: (image: string | null) => Promise<void>;
};

/** Choose, change or remove a picture. It is saved right away. */
export function PictureField({ name, picture, isSet, fit, onSave }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const save = useMutation({
    mutationFn: async (file: File | null) => onSave(file && (await toSmallImage(file, fit))),
  });

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) save.mutate(file);
    event.target.value = ''; // so choosing the same file again also counts
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        {picture}
        <div className="flex items-center gap-1">
          <Button look="quiet" isBusy={save.isPending} onClick={() => input.current?.click()}>
            {save.isPending ? 'Saving…' : `${isSet ? 'Change' : 'Upload'} ${name}`}
          </Button>
          {isSet && (
            <Button
              look="ghost"
              disabled={save.isPending}
              onClick={() => save.mutate(null)}
              aria-label={`Remove ${name}`}
            >
              Remove
            </Button>
          )}
        </div>
        {/* The browser's own file field cannot be styled, so the button opens it. */}
        <input ref={input} type="file" accept="image/*" onChange={choose} hidden />
      </div>
      <FormError error={save.error} onClose={save.reset} />
    </div>
  );
}
