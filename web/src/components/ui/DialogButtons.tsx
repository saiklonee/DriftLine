import type { ReactNode } from 'react';

/** The last row of a long dialog. It stays in view while the rest scrolls behind it. */
export function DialogButtons({ children }: { children: ReactNode }) {
  return (
    <div className="sticky -bottom-6 -mx-6 -mb-6 flex justify-end gap-2 border-t border-line bg-float px-6 py-4">
      {children}
    </div>
  );
}
