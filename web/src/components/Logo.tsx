// The planned line runs straight. The real one drifts away from it.
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <svg viewBox="0 0 40 20" className="h-5 w-10" fill="none" strokeLinecap="round" aria-hidden>
        <path d="M2 5h36" className="stroke-field" strokeWidth="1.5" />
        <path d="M2 5h12c10 0 10 11 24 11" className="stroke-accent" strokeWidth="2.5" />
      </svg>
      Driftline
    </span>
  );
}
