// The planned line runs straight. The real one drifts away from it, in amber.
export function Logo() {
  return (
    <span className="heading inline-flex items-center gap-2.5 text-[15px]">
      <svg viewBox="0 0 32 20" className="h-5 w-8" fill="none" strokeLinecap="round" aria-hidden>
        <path d="M2 4h28" className="stroke-field" strokeWidth="2.25" />
        <path d="M2 4h7c10 0 8 12 21 12" className="stroke-[#f5a83c]" strokeWidth="2.75" />
      </svg>
      Driftline
    </span>
  );
}
