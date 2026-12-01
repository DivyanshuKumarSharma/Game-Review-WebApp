import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { GamesProvider } from './context/GamesContext';
import { Navigation } from './components/Navigation';
import { RequireAuth } from './components/RequireAuth';
import { Notice, Spinner } from './components/ui';
import { ErrorBoundary } from './components/ErrorBoundary';
import { supabaseConfigError } from './lib/supabase';
import { HomePage } from './pages/HomePage';

// Home is in the main bundle; everything else loads when first visited.
const GameDetailPage = lazy(() => import('./pages/GameDetailPage'));
const ForYouPage = lazy(() => import('./pages/ForYouPage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const SquadsPage = lazy(() => import('./pages/SquadsPage'));
const SquadPage = lazy(() => import('./pages/SquadPage'));
const JoinSquadPage = lazy(() => import('./pages/JoinSquadPage'));
const VersusPage = lazy(() => import('./pages/VersusPage'));
const SignInPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.SignInPage })));
const SignUpPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.SignUpPage })));
const ResetPasswordPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.ResetPasswordPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const AddGamePage = lazy(() => import('./pages/AddGamePage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function Crash() {
  return (
    <main className="mx-auto max-w-xl px-4 py-24">
      <Notice>Something broke on this page. It has been reported. Try reloading.</Notice>
    </main>
  );
}

export default function App() {
  if (supabaseConfigError) {
    return (
      <main className="mx-auto max-w-xl px-4 py-24">
        <Notice>{supabaseConfigError}</Notice>
      </main>
    );
  }

  return (
    <BrowserRouter>
      <AuthProvider>
        <GamesProvider>
          <ScrollToTop />
          <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-lime-400 focus:px-4 focus:py-2 focus:text-ink-950">
            Skip to content
          </a>
          <Navigation />
          <ErrorBoundary fallback={<Crash />}>
            <main id="main" className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-6 lg:px-8">
              <Suspense fallback={<Spinner />}>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/games/:slug" element={<GameDetailPage />} />
                  <Route path="/for-you" element={<ForYouPage />} />
                  <Route path="/leaderboard" element={<LeaderboardPage />} />
                  <Route path="/versus" element={<VersusPage />} />
                  <Route path="/versus/:a" element={<VersusPage />} />
                  <Route path="/versus/:a/:b" element={<VersusPage />} />
                  <Route path="/squads" element={<RequireAuth><SquadsPage /></RequireAuth>} />
                  <Route path="/squads/:id" element={<RequireAuth><SquadPage /></RequireAuth>} />
                  <Route path="/join/:code" element={<JoinSquadPage />} />
                  <Route path="/u/:username" element={<ProfilePage />} />
                  <Route path="/me" element={<RequireAuth><SettingsPage /></RequireAuth>} />
                  <Route path="/add-game" element={<RequireAuth><AddGamePage /></RequireAuth>} />
                  <Route path="/signin" element={<SignInPage />} />
                  <Route path="/signup" element={<SignUpPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
            </main>
          </ErrorBoundary>
          <footer className="border-t border-ink-800 py-8 text-center text-xs text-mist-500">
            PlaySuggest · Game data from{' '}
            <a href="https://rawg.io" className="underline hover:text-mist-300" rel="noopener noreferrer" target="_blank">
              RAWG
            </a>
          </footer>
        </GamesProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
