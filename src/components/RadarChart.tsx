import { CATEGORIES, CATEGORY_LABELS, type CategoryScores } from '../types';
import { radarLabelPoint, radarPoint } from '../lib/radar';

export interface RadarSeries {
  label: string;
  scores: CategoryScores;
  /** CSS colour for the outline and points. */
  colour: string;
  dashed?: boolean;
}

/**
 * Hand-drawn SVG radar chart for one or more score sets on a 0–10 scale
 * (no chart library). Out-of-range values are clamped to the chart.
 */
export function RadarChart({
  series,
  size = 300,
  max = 10,
  showValues = true,
  title,
}: {
  series: RadarSeries[];
  size?: number;
  max?: number;
  showValues?: boolean;
  title: string;
}) {
  const centre = size / 2;
  const radius = size / 2 - (size >= 200 ? 48 : 18);
  const rings = [0.2, 0.4, 0.6, 0.8, 1];

  const outline = (ratio: number) =>
    CATEGORIES.map((_, i) => radarPoint(i, ratio * max, max, radius, centre))
      .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ') + ' Z';

  const description = series
    .map((s) => `${s.label}: ${CATEGORIES.map((c) => `${CATEGORY_LABELS[c]} ${s.scores[c].toFixed(1)}`).join(', ')}`)
    .join('. ');

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      className="mx-auto h-auto max-w-full overflow-visible"
      role="img"
      aria-label={`${title}. ${description}`}
    >
      {rings.map((r) => (
        <path key={r} d={outline(r)} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
      ))}
      {CATEGORIES.map((c, i) => {
        const end = radarPoint(i, max, max, radius, centre);
        return <line key={c} x1={centre} y1={centre} x2={end.x} y2={end.y} stroke="rgba(255,255,255,0.08)" />;
      })}

      {series.map((s) => {
        const points = CATEGORIES.map((c, i) => radarPoint(i, s.scores[c], max, radius, centre));
        const d = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + ' Z';
        return (
          <g key={s.label}>
            <path
              d={d}
              fill={s.colour}
              fillOpacity={s.dashed ? 0.04 : 0.16}
              stroke={s.colour}
              strokeWidth={2}
              strokeDasharray={s.dashed ? '5 4' : undefined}
              strokeLinejoin="round"
            />
            {!s.dashed && points.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={3.5} fill={s.colour} />)}
          </g>
        );
      })}

      {size >= 200 &&
        CATEGORIES.map((c, i) => {
          const p = radarLabelPoint(i, radius + 22, centre);
          const first = series[0];
          return (
            <g key={c}>
              <text x={p.x} y={p.y} textAnchor="middle" className="fill-mist-300 font-sans text-[12px] font-medium">
                {CATEGORY_LABELS[c]}
              </text>
              {showValues && first && (
                <text
                  x={p.x}
                  y={p.y + 15}
                  textAnchor="middle"
                  className="font-display text-[12px] font-bold"
                  fill={first.colour}
                >
                  {first.scores[c].toFixed(1)}
                </text>
              )}
            </g>
          );
        })}
    </svg>
  );
}

export function RadarLegend({ series }: { series: RadarSeries[] }) {
  return (
    <ul className="mt-3 flex flex-wrap justify-center gap-4 text-xs text-mist-400">
      {series.map((s) => (
        <li key={s.label} className="flex items-center gap-2">
          <svg width="18" height="6" aria-hidden>
            <line x1="0" y1="3" x2="18" y2="3" stroke={s.colour} strokeWidth="2.5" strokeDasharray={s.dashed ? '4 3' : undefined} />
          </svg>
          {s.label}
        </li>
      ))}
    </ul>
  );
}
