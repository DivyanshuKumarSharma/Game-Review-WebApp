export type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-lime-400 text-ink-950 hover:bg-lime-300 shadow-glow',
  secondary: 'border border-ink-600 bg-ink-800 text-mist-100 hover:border-ink-500 hover:bg-ink-700',
  ghost: 'text-mist-300 hover:bg-ink-800 hover:text-mist-50',
  danger: 'border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20',
};

export const SIZES = {
  sm: 'h-8 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-base gap-2',
};

export function buttonClass(variant: Variant = 'primary', size: keyof typeof SIZES = 'md', extra = '') {
  return `inline-flex items-center justify-center rounded-xl font-semibold transition-all duration-150
    disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98] ${VARIANTS[variant]} ${SIZES[size]} ${extra}`;
}
