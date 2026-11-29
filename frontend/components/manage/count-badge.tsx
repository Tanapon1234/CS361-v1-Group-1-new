/** A small red count beside a menu item or tab: things waiting for this user */
export function CountBadge({ count, label }: { count: number; label: string }) {
  return (
    <span
      aria-label={`${label} ${count}`}
      className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-semibold text-white tabular-nums"
    >
      {count}
    </span>
  );
}
