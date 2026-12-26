import { Dialog as Radix } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** For dialogs that explain themselves. Screen readers still hear the title. */
  hideTitle?: boolean;
  className?: string;
  children: ReactNode;
};

// Radix keeps the keyboard inside the dialog, closes it on Escape, and returns
// the focus to the button that opened it.
export function Dialog({ open, onOpenChange, title, description, hideTitle, className, children }: Props) {
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 animate-fade bg-[light-dark(rgb(30_30_40/0.35),rgb(0_0_0/0.6))] backdrop-blur-[2px]" />
        <Radix.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'floating fixed inset-x-4 top-[12vh] z-50 mx-auto max-h-[80vh] max-w-md animate-pop overflow-y-auto rounded-2xl p-6 focus:outline-none',
            className,
          )}
        >
          <Radix.Title className={hideTitle ? 'sr-only' : 'heading text-lg'}>{title}</Radix.Title>
          {description && (
            <Radix.Description className="mt-1.5 leading-relaxed text-pretty text-muted">
              {description}
            </Radix.Description>
          )}
          {children}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
