import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Plus, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useGames } from '../context/GamesContext';
import { addGame, importFromRawg, searchRawg, type RawgSearchResult } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { fieldErrors, gameSchema } from '../lib/validation';
import { CATEGORIES, CATEGORY_LABELS } from '../types';
import { GameCover } from '../components/GameCover';
import { Button, Field, Notice, PageHeader } from '../components/ui';

function RawgSearch() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { refresh } = useGames();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [results, setResults] = useState<RawgSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) return setError('Type at least 2 characters');
    setSearching(true);
    setError(null);
    try {
      setResults(await searchRawg(q));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSearching(false);
    }
  }

  async function add(result: RawgSearchResult) {
    setAdding(result.rawgId);
    setError(null);
    try {
      const slug = await importFromRawg(result.rawgId);
      await refresh();
      navigate(`/games/${slug}`);
    } catch (err) {
      setError(friendlyError(err));
      setAdding(null);
    }
  }

  return (
    <section className="surface p-6" aria-labelledby="rawg-heading">
      <h2 id="rawg-heading" className="text-lg font-semibold text-mist-50">Find it on RAWG</h2>
      <p className="mb-4 text-sm text-mist-400">
        Search RAWG&apos;s database of 500,000+ games. Adding one brings in its cover, description, developer and platforms.
      </p>
      <form onSubmit={search} className="flex gap-2">
        <label htmlFor="rawg-query" className="sr-only">Game title</label>
        <input id="rawg-query" className="input" value={query} placeholder="e.g. Hades II" onChange={(e) => setQuery(e.target.value)} />
        <Button type="submit" busy={searching}>
          <Search className="h-4 w-4" aria-hidden /> Search
        </Button>
      </form>
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      {results && (
        <ul className="mt-5 space-y-2" aria-label="Search results">
          {results.length === 0 && <li className="text-sm text-mist-400">No matches. Try a different spelling.</li>}
          {results.map((r) => (
            <li key={r.rawgId} className="flex items-center gap-3 rounded-xl border border-ink-700 p-2">
              <GameCover src={r.imageUrl} title={r.title} className="aspect-video w-24 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-mist-50">{r.title}</p>
                <p className="truncate text-xs text-mist-500">
                  {[r.released?.slice(0, 4), r.platforms.slice(0, 4).join(', ')].filter(Boolean).join(' · ')}
                </p>
              </div>
              {r.alreadyAdded ? (
                <Link to={`/games/${r.alreadyAdded}`} className="flex items-center gap-1 text-sm text-lime-400">
                  <Check className="h-4 w-4" aria-hidden /> Added
                </Link>
              ) : (
                <Button size="sm" variant="secondary" busy={adding === r.rawgId} disabled={adding != null} onClick={() => add(r)}>
                  <Plus className="h-4 w-4" aria-hidden /> Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const EMPTY = {
  title: '', description: '', developer: '', publisher: '', genre: '', platform: '', image_url: '', release_date: '',
  gameplay_score: 7, graphics_score: 7, story_score: 7, sound_score: 7, value_score: 7,
};

function ManualForm() {
  const { userId } = useAuth();
  const { refresh } = useGames();
  const navigate = useNavigate();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const text = (key: keyof typeof EMPTY) => ({
    id: `game-${key}`,
    value: values[key] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues({ ...values, [key]: e.target.value }),
    className: 'input',
    'aria-invalid': Boolean(errors[key]),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = gameSchema.safeParse({
      ...values,
      platform: values.platform.split(',').map((p) => p.trim()).filter(Boolean),
      release_date: values.release_date || null,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setSaving(true);
    try {
      const slug = await addGame(parsed.data, userId!);
      await refresh();
      navigate(`/games/${slug}`);
    } catch (err) {
      setError(friendlyError(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="surface space-y-4 p-6" aria-labelledby="manual-heading">
      <h2 id="manual-heading" className="flex items-center gap-2 text-lg font-semibold text-mist-50">
        <ShieldCheck className="h-4 w-4 text-lime-400" aria-hidden /> Add by hand (admin)
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" htmlFor="game-title" error={errors.title}><input {...text('title')} /></Field>
        <Field label="Genre" htmlFor="game-genre" error={errors.genre}><input {...text('genre')} /></Field>
        <Field label="Developer" htmlFor="game-developer" error={errors.developer}><input {...text('developer')} /></Field>
        <Field label="Publisher" htmlFor="game-publisher" error={errors.publisher}><input {...text('publisher')} /></Field>
        <Field label="Platforms" htmlFor="game-platform" error={errors.platform} hint="Comma-separated, e.g. PC, Nintendo Switch">
          <input {...text('platform')} />
        </Field>
        <Field label="Release date (optional)" htmlFor="game-release_date" error={errors.release_date}>
          <input type="date" {...text('release_date')} />
        </Field>
      </div>
      <Field label="Cover image URL (https)" htmlFor="game-image_url" error={errors.image_url}><input {...text('image_url')} /></Field>
      <Field label="Description" htmlFor="game-description" error={errors.description}>
        <textarea rows={4} {...text('description')} />
      </Field>
      <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <legend className="mb-2 text-sm text-mist-400">Starting scores (0–10), used until people review it</legend>
        {CATEGORIES.map((c) => {
          const key = `${c}_score` as const;
          return (
            <label key={c} className="text-sm text-mist-400">
              {CATEGORY_LABELS[c]}
              <input
                type="number" min={0} max={10} step={0.1} className="input mt-1"
                value={values[key]} onChange={(e) => setValues({ ...values, [key]: Number(e.target.value) })}
              />
            </label>
          );
        })}
      </fieldset>
      {error && <Notice>{error}</Notice>}
      <Button type="submit" busy={saving}>Add game</Button>
    </form>
  );
}

export default function AddGamePage() {
  const { isAdmin } = useAuth();
  return (
    <>
      <PageHeader eyebrow="Catalogue" title="Add a game">
        Missing something your squad plays? Add it and it&apos;s available to everyone.
      </PageHeader>
      <div className="grid gap-8 lg:grid-cols-2">
        <RawgSearch />
        {isAdmin && <ManualForm />}
      </div>
    </>
  );
}
