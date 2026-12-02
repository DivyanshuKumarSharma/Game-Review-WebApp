import { CATEGORIES, CATEGORY_LABELS, type Taste } from '../types';

const LEVELS = ['Don’t care', 'Barely', 'A little', 'Somewhat', 'Matters', 'Matters a lot', 'Essential'];

function describe(weight: number) {
  return LEVELS[Math.round((weight / 10) * (LEVELS.length - 1))];
}

export function TasteSliders({ taste, onChange }: { taste: Taste; onChange: (taste: Taste) => void }) {
  return (
    <div className="space-y-4">
      {CATEGORIES.map((c) => (
        <label key={c} htmlFor={`taste-${c}`} className="block">
          <span className="flex items-baseline justify-between">
            <span className="font-medium text-mist-100">{CATEGORY_LABELS[c]}</span>
            <span className="text-sm text-mist-400">
              {describe(taste[c])} <span className="font-semibold text-lime-400">{taste[c]}</span>
            </span>
          </span>
          <input
            id={`taste-${c}`}
            type="range"
            min={0}
            max={10}
            value={taste[c]}
            onChange={(e) => onChange({ ...taste, [c]: Number(e.target.value) })}
            className="mt-1 w-full"
          />
        </label>
      ))}
    </div>
  );
}
