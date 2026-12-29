export interface FundSegment {
  key: string;
  label: string;
  /** Share of the payment, in any consistent unit. */
  weight: number;
  tone: number;
  credit?: boolean;
}

export const TONES = ["bg-ink", "bg-slate", "bg-steel", "bg-mist", "bg-graphite"] as const;

export function toneClass(tone: number, credit = false): string {
  if (credit) return "hatch";
  return TONES[tone % TONES.length]!;
}

/** The amount due, drawn to scale from the balances that fund it. */
export function FundBar({
  segments,
  total,
  height = "h-14",
  animate = true,
}: {
  segments: readonly FundSegment[];
  total: number;
  height?: string;
  animate?: boolean;
}) {
  const label = segments
    .map((segment) => `${segment.label} ${Math.round((segment.weight / total) * 100)}%`)
    .join(", ");
  return (
    <div
      role="img"
      aria-label={segments.length ? `Funded by ${label}` : "Not funded yet"}
      className={`flex w-full gap-px border border-steel bg-surface p-1 ${height}`}
    >
      {segments.map((segment, index) => (
        <span
          key={segment.key}
          style={{
            width: `${(segment.weight / total) * 100}%`,
            animationDelay: `${index * 160}ms`,
          }}
          className={`block h-full origin-left transition-[width] duration-500 ease-settle ${toneClass(segment.tone, segment.credit)} ${animate ? "animate-settle" : ""}`}
        />
      ))}
    </div>
  );
}
