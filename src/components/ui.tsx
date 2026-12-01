import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { buttonClass, type SIZES, type Variant } from './buttonClass';

// Small shared building blocks. Kept in one file because each is a few lines.

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: keyof typeof SIZES;
  busy?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', busy = false, className = '', children, disabled, ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      className={buttonClass(variant, size, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className = '',
  ...rest
}: LinkProps & { variant?: Variant; size?: keyof typeof SIZES }) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-mist-300">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-mist-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-16 text-mist-400">
      <Loader2 className="h-5 w-5 animate-spin text-lime-400" aria-hidden />
      <span>{label}…</span>
    </div>
  );
}

export function Notice({ tone = 'error', children }: { tone?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const tones = {
    error: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
    success: 'border-lime-500/40 bg-lime-400/10 text-lime-200',
    info: 'border-sky-400/40 bg-sky-400/10 text-sky-200',
  };
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="surface flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 rounded-2xl bg-ink-800 p-4 text-lime-400">{icon}</div>
      <h3 className="text-lg font-semibold text-mist-50">{title}</h3>
      {children && <div className="mt-2 max-w-md text-sm text-mist-400">{children}</div>}
    </div>
  );
}

const AVATAR_COLOURS = ['bg-lime-400', 'bg-rose-400', 'bg-sky-400', 'bg-amber-400', 'bg-lime-300', 'bg-rose-300'];

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const hash = [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const sizes = { sm: 'h-6 w-6 text-[10px]', md: 'h-9 w-9 text-sm', lg: 'h-14 w-14 text-xl' };
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-display font-bold text-ink-950 ${
        AVATAR_COLOURS[hash % AVATAR_COLOURS.length]
      } ${sizes[size]}`}
    >
      {name.replace(/^player_/, '').charAt(0).toUpperCase() || '?'}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  children,
  actions,
}: {
  eyebrow?: string;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-3xl font-bold text-mist-50 sm:text-4xl">{title}</h1>
        {children && <p className="mt-2 max-w-2xl text-mist-400">{children}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </header>
  );
}
