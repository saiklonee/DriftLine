import type { ReactNode } from 'react';

type Props = { title: string; about: string; children: ReactNode };

/** One row of a settings page: what it is on the left, the form on the right. */
export function SettingsSection({ title, about, children }: Props) {
  return (
    <section className="grid gap-4 py-7 md:grid-cols-[14rem_1fr] md:gap-10">
      <div>
        <h2 className="font-medium">{title}</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-pretty text-muted">{about}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
