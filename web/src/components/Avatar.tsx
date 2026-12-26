export function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = words[0]!.charAt(0) + (words.length > 1 ? words.at(-1)!.charAt(0) : '');
  return (
    <span
      aria-hidden
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-[#4a67ea] to-[#7f55d8] text-xs font-semibold text-white uppercase"
    >
      {initials}
    </span>
  );
}
