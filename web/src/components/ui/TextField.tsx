import { useId, type ComponentProps } from 'react';
import { cn } from '../../lib/cn';

type Props = ComponentProps<'input'> & { label: string; hideLabel?: boolean; hint?: string };

export function TextField({ label, hideLabel, hint, className, ...props }: Props) {
  const id = useId();
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1.5 block font-medium wrap-anywhere'}>
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        // 16px text on phones stops iPhones from zooming in when it is tapped.
        className="h-10 w-full rounded-[10px] border border-field bg-well px-3 text-base transition-colors placeholder:text-muted hover:border-muted focus-visible:border-accent focus-visible:outline-offset-0 sm:text-sm"
        {...props}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
