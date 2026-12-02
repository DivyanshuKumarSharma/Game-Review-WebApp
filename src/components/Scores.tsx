import { Star, Sparkles } from 'lucide-react';

/** Community score: the review average, or a dimmed RAWG-based estimate. */
export function CommunityScore({
  value,
  estimated,
  count,
  size = 'sm',
}: {
  value: number | null;
  estimated?: boolean;
  count?: number;
  size?: 'sm' | 'lg';
}) {
  const label =
    value == null
      ? 'Not rated yet'
      : estimated
        ? `Estimated ${value.toFixed(1)} out of 10 from RAWG, no reviews yet`
        : `${value.toFixed(1)} out of 10 from ${count ?? 0} review${count === 1 ? '' : 's'}`;
  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex items-center gap-1 rounded-lg bg-ink-950/80 font-semibold backdrop-blur ${
        size === 'lg' ? 'px-3 py-1.5 text-lg' : 'px-2 py-0.5 text-sm'
      } ${estimated ? 'text-mist-400' : 'text-mist-50'}`}
    >
      <Star className={`${size === 'lg' ? 'h-5 w-5' : 'h-3.5 w-3.5'} fill-amber-400 text-amber-400`} aria-hidden />
      {value == null ? '–' : value.toFixed(1)}
      {estimated && <span className="text-[10px] font-medium uppercase tracking-wide">est</span>}
    </span>
  );
}

/** Taste Match: how well a game fits the signed-in player, as a ring. */
export function MatchRing({ score, size = 56, label = 'for you' }: { score: number; size?: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, score / 10));
  const hue = score >= 8 ? '#c8f65c' : score >= 6.5 ? '#ffc24d' : '#ff6f9c';
  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        background: `conic-gradient(${hue} ${pct * 360}deg, rgba(255,255,255,0.08) 0deg)`,
      }}
      role="img"
      aria-label={`Taste Match ${score.toFixed(1)} out of 10 ${label}`}
    >
      <div
        className="flex flex-col items-center justify-center rounded-full bg-ink-900"
        style={{ width: size - 8, height: size - 8 }}
      >
        <span className="font-display font-bold leading-none text-mist-50" style={{ fontSize: size * 0.3 }}>
          {score.toFixed(1)}
        </span>
        {size >= 56 && <span className="mt-0.5 text-[9px] uppercase tracking-wider text-mist-400">{label}</span>}
      </div>
    </div>
  );
}

export function MatchPill({ score }: { score: number }) {
  const tone =
    score >= 8 ? 'bg-lime-400 text-ink-950' : score >= 6.5 ? 'bg-amber-400 text-ink-950' : 'bg-rose-400 text-ink-950';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${tone}`}
      title="Taste Match: predicted score for you"
    >
      <Sparkles className="h-3 w-3" aria-hidden />
      {score.toFixed(1)} for you
    </span>
  );
}
