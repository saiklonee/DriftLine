import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/cn';
import { Spinner } from './Spinner';

/** Exported for links that should look like a button. */
export const buttonStyle = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] font-medium whitespace-nowrap transition duration-150 select-none active:scale-[0.98] active:brightness-95 disabled:pointer-events-none disabled:opacity-45 aria-busy:pointer-events-none',
  {
    variants: {
      look: {
        primary: 'raised-accent text-white hover:brightness-110',
        quiet: 'raised hover:brightness-105',
        danger: 'raised-danger text-white hover:brightness-110',
        ghost: 'text-muted hover:bg-hover hover:text-ink',
      },
      size: {
        normal: 'h-9 px-3.5',
        large: 'h-11 px-5',
        icon: 'size-9',
      },
    },
    defaultVariants: { look: 'primary', size: 'normal' },
  },
);

/** For a link in a line of text. */
export const linkStyle =
  'font-medium text-ink underline decoration-field underline-offset-4 hover:decoration-current';

type Props = ComponentProps<'button'> &
  VariantProps<typeof buttonStyle> & {
    /** Shows a spinner and ignores clicks. Use `disabled` when there is nothing to do yet. */
    isBusy?: boolean;
  };

export function Button({ look, size, isBusy, className, onClick, children, ...props }: Props) {
  return (
    <button
      type="button"
      className={cn(buttonStyle({ look, size }), className)}
      // Not `disabled`: that would look switched off and lose the keyboard focus.
      aria-busy={isBusy || undefined}
      aria-disabled={isBusy || undefined}
      onClick={isBusy ? (event) => event.preventDefault() : onClick}
      {...props}
    >
      {isBusy && <Spinner />}
      {children}
    </button>
  );
}
