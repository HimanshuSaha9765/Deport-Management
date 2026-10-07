"use client";

/**
 * A donut chart drawn as plain SVG.
 *
 * No charting library on purpose: the whole app must stay installable on a
 * 8 GB laptop with no extra dependencies, and the preview iframe cannot load
 * anything from a CDN. Pure SVG also prints correctly, which a canvas does not.
 */

export type Slice = { label: string; value: number };

const PALETTE = [
  "#2563eb",
  "#0891b2",
  "#059669",
  "#ca8a04",
  "#dc2626",
  "#7c3aed",
  "#db2777",
  "#475569",
  "#15803d",
  "#b45309",
];

export function sliceColour(i: number) {
  return PALETTE[i % PALETTE.length];
}

export default function Pie({
  slices,
  size = 170,
  thickness = 26,
  format,
}: {
  slices: Slice[];
  size?: number;
  thickness?: number;
  format: (n: number) => string;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);

  if (total <= 0)
    return (
      <div
        className="flex items-center justify-center rounded-full border border-dashed border-border text-[11px] text-ink-subtle"
        style={{ width: size, height: size }}
      >
        nothing yet
      </div>
    );

  const r = (size - thickness) / 2;
  const c = size / 2;
  const circumference = 2 * Math.PI * r;

  let offset = 0;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img">
      {/* a single slice would otherwise draw nothing, so lay a full ring down */}
      {slices.length === 1 && (
        <circle
          cx={c}
          cy={c}
          r={r}
          fill="none"
          stroke={sliceColour(0)}
          strokeWidth={thickness}
        />
      )}

      {slices.length > 1 &&
        slices.map((s, i) => {
          const frac = s.value / total;
          const dash = frac * circumference;
          const el = (
            <circle
              key={s.label}
              cx={c}
              cy={c}
              r={r}
              fill="none"
              stroke={sliceColour(i)}
              strokeWidth={thickness}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${c} ${c})`}
            />
          );
          offset += dash;
          return el;
        })}

      <text
        x={c}
        y={c - 4}
        textAnchor="middle"
        className="fill-current text-ink"
        style={{ fontSize: 13, fontWeight: 600 }}
      >
        {format(total)}
      </text>
      <text
        x={c}
        y={c + 12}
        textAnchor="middle"
        className="fill-current text-ink-subtle"
        style={{ fontSize: 10 }}
      >
        total
      </text>
    </svg>
  );
}

/** The legend that belongs beside a Pie. Kept separate so it can wrap freely. */
export function PieLegend({
  slices,
  format,
}: {
  slices: Slice[];
  format: (n: number) => string;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;

  return (
    <ul className="min-w-[180px] flex-1 space-y-1">
      {slices.map((s, i) => (
        <li key={s.label} className="flex items-center gap-2 text-[12px]">
          <span
            className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
            style={{ background: sliceColour(i) }}
          />
          <span className="flex-1 truncate">{s.label}</span>
          <span className="tabular text-ink-muted">{format(s.value)}</span>
          <span className="tabular w-10 text-right text-ink-subtle">
            {Math.round((s.value / total) * 100)}%
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Simple horizontal bars, used for month-on-month strips. */
export function Bars({
  rows,
  format,
}: {
  rows: { label: string; value: number; tone?: string }[];
  format: (n: number) => string;
}) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);

  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-2 text-[12px]">
          <span className="w-16 shrink-0 text-ink-muted">{r.label}</span>
          <span className="h-3 flex-1 overflow-hidden rounded-sm bg-bg">
            <span
              className={`block h-full rounded-sm ${r.tone ?? "bg-brand"}`}
              style={{ width: `${(Math.abs(r.value) / max) * 100}%` }}
            />
          </span>
          <span className="tabular w-24 text-right">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}
