import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Gamepad2, LogOut, PlusCircle, Settings, Sparkles, Swords, Trophy, Users, LayoutGrid, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Avatar, ButtonLink } from './ui';

const NAV = [
  { to: '/', label: 'Browse', icon: LayoutGrid, end: true },
  { to: '/for-you', label: 'For you', icon: Sparkles },
  { to: '/squads', label: 'Squads', icon: Users },
  { to: '/versus', label: 'Versus', icon: Swords },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
];

function UserMenu() {
  const { profile, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  if (!profile) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-full border border-ink-700 bg-ink-850 py-1 pl-1 pr-3 text-sm text-mist-100 hover:border-ink-500"
      >
        <Avatar name={profile.username} size="sm" />
        <span className="hidden max-w-32 truncate sm:inline">{profile.username}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-52 rounded-xl border border-ink-600 bg-ink-850 p-1 shadow-2xl">
          <Link role="menuitem" to={`/u/${profile.username}`} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-ink-700">
            <User className="h-4 w-4" aria-hidden /> My profile
          </Link>
          <Link role="menuitem" to="/me" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-ink-700">
            <Settings className="h-4 w-4" aria-hidden /> Taste & settings
          </Link>
          <button
            role="menuitem"
            onClick={async () => {
              await signOut();
              navigate('/');
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-300 hover:bg-ink-700"
          >
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function Navigation() {
  const { userId, loading } = useAuth();
  const location = useLocation();
  const signInLink = `/signin?next=${encodeURIComponent(location.pathname + location.search)}`;

  return (
    <header className="sticky top-0 z-30 border-b border-ink-800 bg-ink-950/85 backdrop-blur-lg">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2" aria-label="PlaySuggest home">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-400 text-ink-950 shadow-glow">
            <Gamepad2 className="h-5 w-5" aria-hidden />
          </span>
          <span className="hidden font-display text-xl font-bold tracking-tight text-mist-50 sm:inline">
            Play<span className="text-lime-400">Suggest</span>
          </span>
        </Link>

        <nav aria-label="Main" className="hidden flex-1 items-center gap-1 md:flex">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive ? 'bg-ink-800 text-lime-400' : 'text-mist-400 hover:bg-ink-850 hover:text-mist-100'
                }`
              }
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {userId && (
            <ButtonLink to="/add-game" variant="ghost" size="sm" aria-label="Add a game">
              <PlusCircle className="h-4 w-4" aria-hidden />
              <span className="hidden lg:inline">Add game</span>
            </ButtonLink>
          )}
          {!loading && (userId ? <UserMenu /> : <ButtonLink to={signInLink} size="sm">Sign in</ButtonLink>)}
        </div>
      </div>

      <nav aria-label="Main (mobile)" className="flex gap-1 overflow-x-auto border-t border-ink-800 px-2 py-1.5 md:hidden">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                isActive ? 'bg-ink-800 text-lime-400' : 'text-mist-400'
              }`
            }
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
