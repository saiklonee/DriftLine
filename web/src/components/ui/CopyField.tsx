import { CheckIcon, CopyIcon } from '@phosphor-icons/react';
import { useRef, useState } from 'react';
import { Button } from './Button';
import { TextField } from './TextField';

type Props = { label: string; value: string; autoFocus?: boolean };

/** Text that you take somewhere else, with a button that copies it. */
export function CopyField({ label, value, autoFocus }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [isCopied, setIsCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setIsCopied(true);
    } catch {
      // The browser said no. Select the text, so they can copy it themselves.
      box.current?.querySelector('input')?.select();
    }
  }

  return (
    <div ref={box} className="flex items-end gap-2">
      <TextField
        label={label}
        value={value}
        onFocus={(event) => event.target.select()}
        className="flex-1"
        readOnly
      />
      <Button
        look={isCopied ? 'quiet' : 'primary'}
        onClick={() => void copy()}
        className="h-10 w-26"
        aria-label={isCopied ? undefined : `Copy ${label.toLowerCase()}`}
        autoFocus={autoFocus}
      >
        {isCopied ? <CheckIcon size={16} aria-hidden /> : <CopyIcon size={16} aria-hidden />}
        {isCopied ? 'Copied' : 'Copy'}
      </Button>
      {/* Tells screen readers, because they do not notice that the button changed. */}
      <span role="status" className="sr-only">
        {isCopied && `${label} copied`}
      </span>
    </div>
  );
}
