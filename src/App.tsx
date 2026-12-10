import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Hub } from 'aws-amplify/utils';
import { DemoSignIn } from './pages/DemoSignIn';
import { EqubList } from './pages/EqubList';
import { EqubView } from './pages/EqubView';
import { JoinPage } from './pages/JoinPage';
import { ProofPage } from './pages/ProofPage';
import { Shell } from './components/Shell';
import { Am, Mark } from './components/ui';
import { go, takeRememberedJoin, useRoute } from './lib/hooks';
import { store } from './store';
import type { Me } from './store/types';

const loadCloudSignIn = () => import('./pages/CloudSignIn');
const CloudSignIn = lazy(loadCloudSignIn);
// Nobody signed in last time: fetch the landing page now, alongside the session
// check, instead of only after it.
if (store.mode === 'cloud' && !store.cachedMe?.()) void loadCloudSignIn();

// The moment before we know who's here: the logo, not a blank page.
function Boot() {
  return (
    <div className="boot" aria-busy="true">
      <Mark size={44} />
    </div>
  );
}

// A hosted-UI / Google sign-in redirects back with ?code=…&state=… (or ?error=).
// Amplify completes the token exchange in the background; we must NOT block the
// first render on store.me() while it's in flight, or fetchAuthSession() hangs
// and the app is stuck on a blank boot screen.
function oauthRedirectParams(): URLSearchParams | null {
  if (store.mode !== 'cloud') return null;
  const p = new URLSearchParams(location.search);
  return p.has('code') || p.has('error') ? p : null;
}

function clearOAuthQuery() {
  const url = new URL(location.href);
  let changed = false;
  for (const k of ['code', 'state', 'error', 'error_description']) {
    if (url.searchParams.has(k)) {
      url.searchParams.delete(k);
      changed = true;
    }
  }
  if (changed) history.replaceState(null, '', url.pathname + url.search + url.hash);
}

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(() => store.cachedMe?.() ?? undefined);
  const [authError, setAuthError] = useState<string | undefined>();
  const [oauth] = useState(oauthRedirectParams);
  const route = useRoute();

  const refreshMe = useCallback(async () => setMe(await store.me()), []);

  // Normal load: read who's signed in. During an OAuth redirect we skip this —
  // reading the session now would await Amplify's in-flight exchange and hang.
  useEffect(() => {
    if (!oauth) void refreshMe();
  }, [oauth, refreshMe]);

  // OAuth redirect: let the background exchange finish, driven by Hub events, so
  // we never block on a hanging session read. Success → read the session; failure
  // or a silent stall → fall back to the sign-in page with the error shown.
  useEffect(() => {
    if (!oauth) return;
    let done = false;
    const finish = (err?: string) => {
      if (done) return;
      done = true;
      clearOAuthQuery();
      if (err) {
        setAuthError(err);
        setMe(null);
      } else {
        void refreshMe();
      }
    };
    const directError = oauth.get('error_description') || oauth.get('error');
    const stop = Hub.listen('auth', ({ payload }) => {
      if (payload.event === 'signedIn' || payload.event === 'signInWithRedirect') finish();
      else if (payload.event === 'signInWithRedirect_failure') {
        const data = payload.data as { error?: { message?: string } } | undefined;
        const detail = data?.error?.message;
        finish(`Google sign-in did not finish${detail ? ` (${detail})` : ''}. Please try again.`);
      }
    });
    // Belt and braces: if the event was missed or the exchange silently stalls,
    // read the session with a hard timeout so the page never stays blank.
    const timer = setTimeout(async () => {
      if (done) return;
      const session = await Promise.race([store.me(), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
      if (done) return;
      done = true;
      clearOAuthQuery();
      if (session) setMe(session);
      else {
        if (directError) setAuthError(String(directError));
        setMe(null);
      }
    }, 6000);
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [oauth, refreshMe]);

  // Back from Google while joining an equb: go on to that equb's join page.
  useEffect(() => {
    if (!me) return;
    const code = takeRememberedJoin();
    if (code && route[0] !== 'join') go(`/join/${code}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.userId]);

  const signOut = async () => {
    await store.signOut();
    location.hash = '';
    setMe(null);
  };

  // Public: anyone with a draw's link can check it, signed in or not.
  if (route[0] === 'proof' && route[1]) return <ProofPage key={route[1]} roundId={route[1]} />;

  // Finishing a Google / hosted-UI sign-in: show a real screen, never a blank page.
  if (oauth && me === undefined && !authError) {
    return (
      <div className="boot-signing" role="status" aria-busy="true">
        <div className="boot-spinner" aria-hidden="true" />
        <p>
          Finishing sign-in… <Am>እየገባ ነው…</Am>
        </p>
      </div>
    );
  }

  if (me === undefined) return <Boot />;

  if (!me) {
    // An invite link (#/join/CODE) opened while signed out: carry the code into
    // the sign-in flow so the visitor knows which equb they're joining and lands
    // on the join page once signed in.
    const inviteCode = route[0] === 'join' ? route[1] : route[0] === 'signin' || route[0] === 'signup' ? route[1] : undefined;
    const authPage = route[0] === 'signin' || route[0] === 'signup' ? route[0] : route[0] === 'join' ? 'signup' : undefined;
    return store.mode === 'demo' ? (
      <DemoSignIn onSignedIn={refreshMe} />
    ) : (
      <Suspense fallback={<Boot />}>
        <CloudSignIn key={inviteCode ?? ''} onSignedIn={refreshMe} page={authPage} initialCode={inviteCode} authError={authError} />
      </Suspense>
    );
  }

  const shellProps = { me, onSignOut: signOut };

  if (route[0] === 'e' && route[1]) {
    return <EqubView key={route[1]} equbId={route[1]} tab={route[2] ?? 'home'} me={me} shell={shellProps} />;
  }
  return (
    <Shell {...shellProps}>
      {route[0] === 'join' ? <JoinPage me={me} code={route[1] ?? ''} /> : <EqubList me={me} />}
    </Shell>
  );
}
