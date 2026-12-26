import type { ComponentProps } from 'react';
import { cn } from '../../lib/cn';

type Props = Omit<ComponentProps<'textarea'>, 'aria-label'> & { label: string };

/** Grows with its text. Screen readers hear the label; the placeholder shows it to others. */
export function TextArea({ label, className, ...props }: Props) {
  return (
    <textarea
      aria-label={label}
      rows={1}
      className={cn(
        // 16px text on phones stops iPhones from zooming in when it is tapped.
        'field-sizing-content w-full resize-none rounded-[10px] border border-field bg-well px-3 py-2 text-base leading-relaxed transition-colors placeholder:text-muted hover:border-muted focus-visible:border-accent focus-visible:outline-offset-0 sm:text-sm',
        className,
      )}
      {...props}
    />
  );
}

/** Enter sends, Shift + Enter starts a new line. */
export function isSendKey(event: React.KeyboardEvent) {
  // In Japanese or Chinese, Enter also confirms a word that is still being typed.
  return event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing;
}
