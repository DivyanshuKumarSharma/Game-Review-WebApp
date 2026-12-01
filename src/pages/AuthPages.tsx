import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Gamepad2, MailCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isUsernameTaken } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { safeNext } from '../lib/redirect';
import { supabase } from '../lib/supabase';
import { fieldErrors, signInSchema, signUpSchema } from '../lib/validation';
import { Button, Field, Notice } from '../components/ui';

function AuthCard({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-10">
      <div className="surface animate-fade-up p-8">
        <span className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-lime-400 text-ink-950 shadow-glow">
          <Gamepad2 className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="text-2xl font-bold text-mist-50">{title}</h1>
        <p className="mb-6 mt-1 text-sm text-mist-400">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}

/** Supabase auth errors, reworded for players. */
function authMessage(error: unknown) {
  const message = (error as { message?: string })?.message ?? '';
  if (/invalid login credentials/i.test(message)) return 'That email and password don’t match.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email first: check your inbox for the link.';
  if (/already registered/i.test(message)) return 'There’s already an account with that email. Sign in instead.';
  if (/rate limit|too many/i.test(message)) return 'Too many attempts. Wait a minute and try again.';
  if (/password/i.test(message) && /weak|pwned|leaked/i.test(message)) return 'Pick a stronger password; that one is too common.';
  return friendlyError(error);
}

export function SignInPage() {
  const { signIn, userId } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const { sendPasswordReset } = useAuth();

  useEffect(() => {
    if (userId) navigate(next, { replace: true });
  }, [userId, next, navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = signInSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    try {
      await signIn(parsed.data.email, parsed.data.password);
    } catch (error) {
      setFormError(authMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function forgot() {
    const email = signInSchema.shape.email.safeParse(values.email);
    if (!email.success) return setErrors({ email: 'Enter your email above first' });
    try {
      await sendPasswordReset(email.data);
      setResetSent(true);
    } catch (error) {
      setFormError(authMessage(error));
    }
  }

  return (
    <AuthCard
      title="Welcome back"
      subtitle={<>New here? <Link to={`/signup?next=${encodeURIComponent(next)}`} className="font-semibold text-lime-400 underline">Create an account</Link></>}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Email" htmlFor="email" error={errors.email}>
          <input id="email" type="email" autoComplete="email" className="input" value={values.email}
            onChange={(e) => setValues({ ...values, email: e.target.value })} aria-invalid={Boolean(errors.email)} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password}>
          <input id="password" type="password" autoComplete="current-password" className="input" value={values.password}
            onChange={(e) => setValues({ ...values, password: e.target.value })} aria-invalid={Boolean(errors.password)} />
        </Field>
        {formError && <Notice>{formError}</Notice>}
        {resetSent && <Notice tone="success">If that email has an account, a reset link is on its way.</Notice>}
        <Button type="submit" busy={busy} className="w-full" size="lg">Sign in</Button>
        <button type="button" onClick={forgot} className="w-full text-center text-sm text-mist-400 hover:text-mist-100">
          Forgot your password?
        </button>
      </form>
    </AuthCard>
  );
}

export function SignUpPage() {
  const { signUp, userId } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'), '/me?welcome=1');
  const [values, setValues] = useState({ username: '', email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);

  useEffect(() => {
    if (userId) navigate(next, { replace: true });
  }, [userId, next, navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = signUpSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    try {
      if (await isUsernameTaken(parsed.data.username)) {
        setErrors({ username: 'That username is taken' });
        return;
      }
      const result = await signUp(parsed.data.email, parsed.data.password, parsed.data.username);
      if (result === 'check-email') setCheckEmail(true);
    } catch (error) {
      setFormError(authMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (checkEmail) {
    return (
      <AuthCard title="Check your inbox" subtitle="One more step.">
        <div className="flex gap-3 rounded-xl border border-lime-400/40 bg-lime-400/10 p-4 text-sm text-lime-100">
          <MailCheck className="h-5 w-5 shrink-0 text-lime-400" aria-hidden />
          <p>We sent a confirmation link to <strong>{values.email}</strong>. Open it on this device and you&apos;re in.</p>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Join PlaySuggest"
      subtitle={<>Already have an account? <Link to={`/signin?next=${encodeURIComponent(next)}`} className="font-semibold text-lime-400 underline">Sign in</Link></>}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Username" htmlFor="username" error={errors.username} hint="Shown on your reviews and to your squad. 3–20 letters, numbers or _.">
          <input id="username" autoComplete="username" className="input" value={values.username} maxLength={20}
            onChange={(e) => setValues({ ...values, username: e.target.value })} aria-invalid={Boolean(errors.username)} />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email} hint="Only used to sign in. Never shown to anyone.">
          <input id="email" type="email" autoComplete="email" className="input" value={values.email}
            onChange={(e) => setValues({ ...values, email: e.target.value })} aria-invalid={Boolean(errors.email)} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters.">
          <input id="password" type="password" autoComplete="new-password" className="input" value={values.password}
            onChange={(e) => setValues({ ...values, password: e.target.value })} aria-invalid={Boolean(errors.password)} />
        </Field>
        {formError && <Notice>{formError}</Notice>}
        <Button type="submit" busy={busy} className="w-full" size="lg">Create account</Button>
      </form>
    </AuthCard>
  );
}

/** Landing page for the password-reset email link. */
export function ResetPasswordPage() {
  const { updatePassword } = useAuth();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') setReady(true);
    });
    supabase.auth.getSession().then(({ data: s }) => s.session && setReady(true));
    return () => data.subscription.unsubscribe();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = signUpSchema.shape.password.safeParse(password);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      await updatePassword(parsed.data);
      navigate('/', { replace: true });
    } catch (err) {
      setError(authMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Choose a new password" subtitle="You followed a reset link from your email.">
      {!ready ? (
        <Notice tone="info">Open this page from the link in your reset email.</Notice>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="New password" htmlFor="new-password" hint="At least 8 characters.">
            <input id="new-password" type="password" autoComplete="new-password" className="input" value={password}
              onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {error && <Notice>{error}</Notice>}
          <Button type="submit" busy={busy} className="w-full">Save password</Button>
        </form>
      )}
    </AuthCard>
  );
}
