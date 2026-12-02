import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Link2, Plus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { createSquad, fetchMySquads } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { inviteCodeSchema, squadNameSchema } from '../lib/validation';
import { extractInviteCode } from '../lib/invite';
import { Button, EmptyState, Field, Notice, PageHeader, Spinner } from '../components/ui';

export default function SquadsPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const squads = useAsync(() => fetchMySquads(userId!), [userId]);

  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [invite, setInvite] = useState('');
  const [inviteError, setInviteError] = useState<string>();
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const parsed = squadNameSchema.safeParse(name);
    if (!parsed.success) return setNameError(parsed.error.issues[0].message);
    setNameError(undefined);
    setCreating(true);
    setError(null);
    try {
      const squad = await createSquad(parsed.data);
      navigate(`/squads/${squad.id}?new=1`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setCreating(false);
    }
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    const parsed = inviteCodeSchema.safeParse(extractInviteCode(invite));
    if (!parsed.success) return setInviteError('Paste the invite link your friend sent you');
    navigate(`/join/${parsed.data}`);
  }

  return (
    <>
      <PageHeader eyebrow="Squads" title="Play together">
        A squad is your group of friends. PlaySuggest combines everyone&apos;s taste and platforms to suggest games the
        whole group will enjoy, then you vote or spin for tonight&apos;s pick.
      </PageHeader>

      {error && <div className="mb-6"><Notice>{error}</Notice></div>}

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <section aria-labelledby="my-squads">
          <h2 id="my-squads" className="sr-only">Your squads</h2>
          {squads.loading ? (
            <Spinner label="Loading squads" />
          ) : squads.error ? (
            <Notice>{squads.error}</Notice>
          ) : squads.data?.length ? (
            <ul className="grid gap-4 sm:grid-cols-2">
              {squads.data.map((s) => (
                <li key={s.id} className="surface group relative p-5 transition-colors hover:border-lime-400/50">
                  <div className="flex items-start justify-between">
                    <span className="rounded-xl bg-ink-800 p-2.5 text-lime-400"><Users className="h-5 w-5" aria-hidden /></span>
                    {s.owner_id === userId && <span className="chip">Owner</span>}
                  </div>
                  <h3 className="mt-4 font-display text-xl font-semibold text-mist-50">
                    <Link to={`/squads/${s.id}`} className="after:absolute after:inset-0">{s.name}</Link>
                  </h3>
                  <p className="mt-1 flex items-center justify-between text-sm text-mist-400">
                    {s.member_count} member{s.member_count === 1 ? '' : 's'}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<Users className="h-6 w-6" />} title="No squads yet">
              Create one and send the invite link to your group chat, or join a friend&apos;s with their link.
            </EmptyState>
          )}
        </section>

        <div className="space-y-6">
          <form onSubmit={create} className="surface space-y-4 p-5" noValidate>
            <h2 className="flex items-center gap-2 font-semibold text-mist-50">
              <Plus className="h-4 w-4 text-lime-400" aria-hidden /> New squad
            </h2>
            <Field label="Squad name" htmlFor="squad-name" error={nameError}>
              <input
                id="squad-name"
                className="input"
                value={name}
                maxLength={40}
                placeholder="Friday Night Crew"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Button type="submit" busy={creating} className="w-full">Create squad</Button>
          </form>

          <form onSubmit={join} className="surface space-y-4 p-5" noValidate>
            <h2 className="flex items-center gap-2 font-semibold text-mist-50">
              <Link2 className="h-4 w-4 text-lime-400" aria-hidden /> Join a squad
            </h2>
            <Field label="Invite link or code" htmlFor="invite" error={inviteError}>
              <input
                id="invite"
                className="input"
                value={invite}
                placeholder="https://…/join/a1b2c3d4e5f6"
                onChange={(e) => setInvite(e.target.value)}
              />
            </Field>
            <Button type="submit" variant="secondary" className="w-full">Continue</Button>
          </form>
        </div>
      </div>
    </>
  );
}
