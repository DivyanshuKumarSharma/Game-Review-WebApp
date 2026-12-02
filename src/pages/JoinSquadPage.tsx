import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { joinSquad, previewSquad } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { inviteCodeSchema } from '../lib/validation';
import { Button, ButtonLink, Notice, Spinner } from '../components/ui';

export default function JoinSquadPage() {
  const { code = '' } = useParams();
  const { userId, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const valid = inviteCodeSchema.safeParse(code);
  const preview = useAsync(() => (valid.success ? previewSquad(valid.data) : Promise.resolve(null)), [code]);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    if (!valid.success) return;
    setJoining(true);
    setError(null);
    try {
      const squadId = await joinSquad(valid.data);
      navigate(`/squads/${squadId}`, { replace: true });
    } catch (e) {
      setError(friendlyError(e));
      setJoining(false);
    }
  }

  if (preview.loading || authLoading) return <Spinner label="Checking invite" />;

  const here = `/join/${code}`;

  return (
    <div className="mx-auto max-w-md py-12">
      <div className="surface animate-pop p-8 text-center">
        <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-lime-400 text-ink-950 shadow-glow">
          <Users className="h-7 w-7" aria-hidden />
        </span>
        {!preview.data ? (
          <>
            <h1 className="text-2xl font-bold text-mist-50">This invite doesn&apos;t work</h1>
            <p className="mt-2 text-mist-400">The link may be mistyped, or the squad owner made a new one. Ask them to send it again.</p>
            <ButtonLink to="/" variant="secondary" className="mt-6">Go home</ButtonLink>
          </>
        ) : (
          <>
            <p className="eyebrow">You&apos;re invited</p>
            <h1 className="mt-2 text-3xl font-bold text-mist-50">{preview.data.name}</h1>
            <p className="mt-2 text-mist-400">
              {preview.data.member_count} member{preview.data.member_count === 1 ? '' : 's'} picking games together on PlaySuggest.
            </p>
            {error && <div className="mt-5 text-left"><Notice>{error}</Notice></div>}
            {userId ? (
              <Button size="lg" className="mt-6 w-full" busy={joining} onClick={join}>Join squad</Button>
            ) : (
              <div className="mt-6 space-y-3">
                <ButtonLink to={`/signup?next=${encodeURIComponent(here)}`} size="lg" className="w-full">Create an account to join</ButtonLink>
                <ButtonLink to={`/signin?next=${encodeURIComponent(here)}`} variant="secondary" className="w-full">I already have one</ButtonLink>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
