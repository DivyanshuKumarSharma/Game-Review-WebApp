import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Monitor, Sparkles, Wand2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useGames } from '../context/GamesContext';
import { useAsync } from '../hooks/useAsync';
import { fetchReviewsByUsers, isUsernameTaken, updateProfile } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { inferTaste, MIN_REVIEWS_TO_INFER } from '../lib/scoring';
import { fieldErrors, profileSchema } from '../lib/validation';
import { CATEGORIES, CATEGORY_LABELS, tasteOf, type Taste } from '../types';
import { RadarChart } from '../components/RadarChart';
import { TasteSliders } from '../components/TasteSliders';
import { Button, Field, Notice, PageHeader, Spinner } from '../components/ui';

export default function SettingsPage() {
  const { profile, userId, setProfile } = useAuth();
  const { games } = useGames();
  const [params] = useSearchParams();
  const welcome = params.get('welcome') === '1';
  const reviews = useAsync(() => fetchReviewsByUsers([userId!]), [userId]);

  const [username, setUsername] = useState('');
  const [taste, setTaste] = useState<Taste>({ gameplay: 5, graphics: 5, story: 5, sound: 5, value: 5 });
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setUsername(profile.username);
    setTaste(tasteOf(profile));
    setPlatforms(profile.platforms);
  }, [profile]);

  // Platforms offered: the most common in the catalogue, plus any the user already has.
  const platformOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of games) for (const p of g.platform) counts.set(p, (counts.get(p) ?? 0) + 1);
    const common = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([p]) => p);
    return [...new Set([...common, ...platforms])];
  }, [games, platforms]);

  if (!profile) return <Spinner label="Loading your profile" />;

  const inferred = reviews.data ? inferTaste(reviews.data) : null;

  function learn() {
    if (!inferred) return;
    if (inferred.ok) {
      setTaste(inferred.taste);
      const top = [...CATEGORIES].sort((a, b) => inferred.taste[b] - inferred.taste[a])[0];
      setStatus({
        tone: 'info',
        text: `Learned from ${inferred.basedOn} reviews: your overall score follows ${CATEGORY_LABELS[top].toLowerCase()} most closely. Save to keep it.`,
      });
    } else {
      setStatus({
        tone: 'info',
        text:
          inferred.reason === 'too-few-reviews'
            ? `Review at least ${MIN_REVIEWS_TO_INFER} games first (you have ${inferred.basedOn}).`
            : 'Your overall ratings are all the same, so there is nothing to learn from yet.',
      });
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    const input = {
      username,
      taste_gameplay: taste.gameplay,
      taste_graphics: taste.graphics,
      taste_story: taste.story,
      taste_sound: taste.sound,
      taste_value: taste.value,
      platforms,
    };
    const parsed = profileSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (parsed.data.username !== profile!.username && (await isUsernameTaken(parsed.data.username))) {
        setErrors({ username: 'That username is taken' });
        return;
      }
      setProfile(await updateProfile(userId!, parsed.data));
      setStatus({ tone: 'success', text: 'Saved. Your picks are updated everywhere.' });
    } catch (error) {
      setStatus({ tone: 'error', text: friendlyError(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader eyebrow="Taste & settings" title={welcome ? `Welcome, ${profile.username}!` : 'Your taste'}>
        {welcome
          ? 'Two quick things so PlaySuggest can pick well for you: what you care about in a game, and what you play on.'
          : 'These weights drive your Taste Match scores and your share of every squad pick.'}
      </PageHeader>

      <form onSubmit={save} noValidate className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          <section className="surface space-y-6 p-6" aria-labelledby="taste-heading">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="taste-heading" className="flex items-center gap-2 text-lg font-semibold text-mist-50">
                <Sparkles className="h-4 w-4 text-lime-400" aria-hidden /> How much do you care about…
              </h2>
              <Button type="button" variant="secondary" size="sm" onClick={learn} disabled={!reviews.data}>
                <Wand2 className="h-4 w-4" aria-hidden /> Learn from my reviews
              </Button>
            </div>
            <TasteSliders taste={taste} onChange={setTaste} />
            {errors.taste_gameplay && <Notice>{errors.taste_gameplay}</Notice>}
          </section>

          <section className="surface p-6" aria-labelledby="platforms-heading">
            <h2 id="platforms-heading" className="mb-1 flex items-center gap-2 text-lg font-semibold text-mist-50">
              <Monitor className="h-4 w-4 text-lime-400" aria-hidden /> What do you play on?
            </h2>
            <p className="mb-4 text-sm text-mist-400">Squad picks can stick to games everyone can actually run.</p>
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">Platforms you own</legend>
              {platformOptions.map((p) => {
                const on = platforms.includes(p);
                return (
                  <label
                    key={p}
                    className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors ${
                      on ? 'border-lime-400 bg-lime-400/15 text-lime-200' : 'border-ink-600 text-mist-400 hover:border-ink-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={on}
                      onChange={() => setPlatforms(on ? platforms.filter((x) => x !== p) : [...platforms, p])}
                    />
                    {p}
                  </label>
                );
              })}
            </fieldset>
            {errors.platforms && <div className="mt-3"><Notice>{errors.platforms}</Notice></div>}
          </section>

          <section className="surface p-6" aria-labelledby="account-heading">
            <h2 id="account-heading" className="mb-4 text-lg font-semibold text-mist-50">Account</h2>
            <Field label="Username" htmlFor="username" error={errors.username} hint="Changing it updates the name on all your reviews.">
              <input id="username" className="input" value={username} maxLength={20} onChange={(e) => setUsername(e.target.value)} />
            </Field>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
          <div className="surface p-5">
            <h2 className="text-center font-semibold text-mist-50">Preview</h2>
            <RadarChart title="Your taste profile" size={280} series={[{ label: 'You', scores: taste, colour: '#ff6f9c' }]} />
          </div>
          {status && <Notice tone={status.tone}>{status.text}</Notice>}
          <Button type="submit" size="lg" busy={saving} className="w-full">Save</Button>
          {welcome && (
            <p className="text-center text-sm text-mist-400">
              Then <Link to="/squads" className="font-semibold text-lime-400 underline">start a squad</Link> or{' '}
              <Link to="/for-you" className="font-semibold text-lime-400 underline">see your picks</Link>.
            </p>
          )}
        </aside>
      </form>
    </>
  );
}
