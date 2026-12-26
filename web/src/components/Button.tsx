import type { ComponentProps } from 'react';

const looks = {
  primary: 'bg-accent text-on-accent hover:opacity-90',
  quiet: 'border border-line bg-surface hover:border-field',
  danger: 'border border-danger text-danger hover:bg-danger hover:text-surface',
};

type Props = ComponentProps<'button'> & { look?: keyof typeof looks };

export function Button({ look = 'primary', className = '', ...props }: Props) {
  return (
    <button
      type="button"
      className={`min-h-10 shrink-0 rounded-md px-4 font-medium disabled:pointer-events-none disabled:opacity-50 ${looks[look]} ${className}`}
      {...props}
    />
  );
}
