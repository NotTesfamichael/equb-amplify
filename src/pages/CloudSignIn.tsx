import { Authenticator } from '@aws-amplify/ui-react';
import { fetchAuthSession } from 'aws-amplify/auth';
import { I18n } from 'aws-amplify/utils';
import '@aws-amplify/ui-react/styles.css';
import { useEffect, useState } from 'react';
import { HeroBoard } from '../components/HeroBoard';
import { Am, Mark, Notice } from '../components/ui';
import { ModeToggle } from '../components/ModeToggle';
import { go, rememberJoin, takeRememberedJoin, useAction } from '../lib/hooks';
import { proofLink } from '../lib/share';
import { tryCloudDemo } from '../store/cloud';

// A real drawn round on the live backend, set at build time, so a visitor can check a draw without an account.
const SHOWCASE_ROUND = (import.meta.env.VITE_SHOWCASE_ROUND as string | undefined)?.trim();

function Done({ onSignedIn }: { onSignedIn: () => void }) {
  useEffect(() => {
    onSignedIn();
  }, [onSignedIn]);
  return null;
}

const STEPS: { title: string; body: string; am?: string }[] = [
  { title: 'Start or join', body: 'Set the amount and cadence, share one invite code.', am: 'ኮድ ያጋሩ' },
  { title: 'Pay & confirm', body: 'Snap a receipt, the organizer confirms, the ledger updates for all.' },
  { title: 'Draw, provably', body: 'A sealed seed picks the winner live, and anyone can check it.', am: 'ፍትሃዊ' },
];

// Plain labels, Google first ("Continue with Google"), and the name members see.
I18n.putVocabulariesForLanguage('en', {
  'Sign In with Google': 'Continue with Google',
  'Sign Up with Google': 'Continue with Google',
  'Create Account': 'Create account',
  'Sign In': 'Sign in',
});

const FORM_FIELDS = {
  signIn: {
    username: { label: 'Email', placeholder: '' },
    password: { label: 'Password', placeholder: '' },
  },
  signUp: {
    preferred_username: { label: 'Your name', placeholder: 'Shown to your members', order: 1, isRequired: true },
    email: { label: 'Email', placeholder: '', order: 2 },
    password: { label: 'Password', placeholder: '', order: 3 },
    confirm_password: { label: 'Confirm password', placeholder: '', order: 4 },
  },
};

function AuthHead({ page, pending, error }: { page: AuthPage; pending: string; error?: string }) {
  const signUp = page === 'signup';
  return (
    <div className="auth-solo-head">
      <h1>
        {signUp ? 'Create your account' : 'Sign in'} <Am block>{signUp ? 'መለያ ይፍጠሩ' : 'ይግቡ'}</Am>
      </h1>
      <p>
        {pending
          ? `${signUp ? 'Create an account' : 'Sign in'} to take your spot in the equb.`
          : signUp
            ? 'Start or join an equb in a minute. We email you a 6-digit code to confirm.'
            : 'Welcome back. Your equb is where you left it.'}
      </p>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}

export type AuthPage = 'signin' | 'signup';

// Sign in and create account are their own pages (#/signin, #/signup). An
// invite link (#/join/CODE) opens create account with that equb's code shown.
const toAuth = (page: AuthPage, code?: string) => {
  location.hash = code ? `#/${page}/${code}` : `#/${page}`;
  window.scrollTo(0, 0);
};

export default function CloudSignIn({
  onSignedIn,
  page,
  initialCode,
  authError,
}: {
  onSignedIn: () => void;
  page?: AuthPage;
  initialCode?: string;
  authError?: string;
}) {
  const trial = useAction();

  // "Try demo" calls the backend as a guest, which needs guest AWS credentials
  // (two Cognito round trips). Fetch them once the page is showing, not before it
  // and not on the click.
  useEffect(() => {
    const t = setTimeout(() => void fetchAuthSession().catch(() => {}), 800);
    return () => clearTimeout(t);
  }, []);
  const [showCode, setShowCode] = useState(!!initialCode);
  const [code, setCode] = useState(initialCode ?? '');
  const pending = code.trim().toUpperCase();

  // Google sign-in leaves the site and comes back to "/", without the #/join/CODE
  // part, so remember which equb they were joining; App picks it up once signed in.
  // Leaving this page inside the app (not via the Google redirect, which unloads
  // the page without running this) forgets it again.
  useEffect(() => {
    if (!page || !pending) return;
    rememberJoin(pending);
    return () => void takeRememberedJoin();
  }, [page, pending]);

  // A Google sign-in that failed comes back here with an error: show it where
  // the visitor can try again.
  const shown: AuthPage | undefined = page ?? (authError ? 'signin' : undefined);

  const tryIt = () =>
    void trial.run(async () => {
      const equbId = await tryCloudDemo();
      go(`/e/${equbId}/home`);
      onSignedIn();
    });

  const toTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const goStart = () => toAuth('signup');
  const goJoin = () => {
    setShowCode(true);
    setTimeout(() => document.getElementById('join-code')?.focus(), 50);
  };
  // Joining needs an account, so carry the typed code through sign-in and
  // route to the join page once the visitor is signed in.
  const finishSignIn = () => {
    takeRememberedJoin();
    go(pending ? `/join/${pending}` : '/');
    onSignedIn();
  };

  const jumpTo = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // "See a draw": a real drawn round when one is set at build time, else the offline demo.
  const drawHref = SHOWCASE_ROUND ? proofLink(SHOWCASE_ROUND) : '?demo';

  const header = (
    <header className="nav-bar">
      <a className="nav-brand" href="#/" onClick={(e) => (e.preventDefault(), toTop())} aria-label="equb, home">
        <Mark size={30} />
        <span className="nav-word">
          equb <Am>·ዕቁብ</Am>
        </span>
      </a>
      <nav className="nav-mid" aria-label="Primary">
        <a className="nav-link" href="#how" onClick={jumpTo('how')}>
          How it works
        </a>
        <a className="nav-link" href={drawHref}>
          See a draw
        </a>
      </nav>
      <div className="nav-end">
        <button className="nav-link" type="button" onClick={() => toAuth('signin', pending || undefined)}>
          Sign in
        </button>
        <button className="nav-pill" type="button" disabled={trial.busy} onClick={tryIt}>
          {trial.busy ? 'Setting up…' : 'Open the demo'}
        </button>
        <ModeToggle />
      </div>
    </header>
  );

  if (shown) {
    const signUp = shown === 'signup';
    const other: AuthPage = signUp ? 'signin' : 'signup';
    const otherHref = `#/${other}${pending ? `/${pending}` : ''}`;
    return (
      <main className="landing auth-solo">
        <div className="auth-solo-mode">
          <ModeToggle />
        </div>
        <a className="auth-solo-brand" href="#/" aria-label="equb, home">
          <Mark size={34} />
          <span>
            equb <Am>ዕቁብ</Am>
          </span>
        </a>
        {pending && (
          <p className="auth-solo-join">
            Joining equb <b className="code">{pending}</b>
          </p>
        )}
        <div className="auth-solo-card">
          {/* key: remount so initialState applies when switching pages. */}
          <Authenticator
            key={shown}
            initialState={signUp ? 'signUp' : 'signIn'}
            signUpAttributes={['preferred_username']}
            formFields={FORM_FIELDS}
            components={{
              SignIn: { Header: () => <AuthHead page="signin" pending={pending} error={authError} /> },
              SignUp: { Header: () => <AuthHead page="signup" pending={pending} error={authError} /> },
            }}
          >
            {() => <Done onSignedIn={finishSignIn} />}
          </Authenticator>
        </div>
        <p className="auth-solo-switch">
          {signUp ? 'Already have an account?' : 'New to equb?'} <a href={otherHref}>{signUp ? 'Sign in' : 'Create an account'}</a>
        </p>
        <a className="auth-solo-back" href="#/">
          ← Back to home <Am>ተመለስ</Am>
        </a>
      </main>
    );
  }

  return (
    <>
      {header}

      <div className="landing">
        <section className="landing-hero">
        <div className="landing-copy">
          <span className="chip strong landing-eyebrow">
            Provably fair · <Am>ፍትሃዊ</Am>
          </span>
          <h1>
            The equb, now with <span className="hl">a ledger</span> and a draw you can prove.
          </h1>
          <p>Run your rotating savings group online. Everyone sees who paid, the pot, and a live draw whose winner anyone can verify.</p>
          <div className="landing-cta">
            <button className="btn primary big" type="button" onClick={goStart}>
              Start an equb
            </button>
            <button className="btn big" type="button" onClick={goJoin} aria-expanded={showCode}>
              Join with a code
            </button>
          </div>
          {showCode && (
            <form
              className="landing-join"
              onSubmit={(e) => {
                e.preventDefault();
                if (pending) toAuth('signup', pending);
              }}
            >
              <input
                id="join-code"
                className="join-code-input"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Invite code"
                aria-label="Invite code"
                maxLength={12}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
              />
              <button className="btn primary" type="submit" disabled={!pending}>
                Continue
              </button>
            </form>
          )}
          <div className="muted" style={{ fontSize: 13 }}>
            No app to install · free to try · <Am>በነፃ ይሞክሩ</Am>
          </div>
          {trial.error && <Notice kind="error">{trial.error}</Notice>}
          <div className="hero-notes">
            {SHOWCASE_ROUND && (
              <a className="hero-note" href={proofLink(SHOWCASE_ROUND)}>
                <span className="hero-note-ico" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
                    <path d="M9 12l2 2 4-4" />
                  </svg>
                </span>
                <span className="hero-note-text">
                  <b>See a real draw, verify it yourself</b>
                  <i>A sealed seed picks the winner, no account needed.</i>
                </span>
                <span className="hero-note-go" aria-hidden="true">→</span>
              </a>
            )}
            <a className="hero-note" href="?demo">
              <span className="hero-note-ico" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="11" height="9" rx="2" />
                  <rect x="10" y="11" width="11" height="9" rx="2" />
                </svg>
              </span>
              <span className="hero-note-text">
                <b>Watch two people see one draw</b>
                <i>Open the offline demo in two windows.</i>
              </span>
              <span className="hero-note-go" aria-hidden="true">→</span>
            </a>
          </div>
        </div>
        <HeroBoard />
      </section>

      <ol className="landing-steps" id="how">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <span className="step-n num">{i + 1}</span>
            <h2>{s.title}</h2>
            <p>
              {s.body}
              {s.am ? (
                <>
                  {' '}
                  <Am>{s.am}</Am>
                </>
              ) : null}
            </p>
          </li>
        ))}
      </ol>

      <section className="landing-cta-band" aria-labelledby="cta-h">
        <h2 id="cta-h">
          Run your own equb <Am block>የራስዎን ዕቁብ ይጀምሩ</Am>
        </h2>
        <div className="landing-cta">
          <button className="btn primary big" type="button" onClick={() => toAuth('signup')}>
            Create an account
          </button>
          <button className="btn big" type="button" onClick={() => toAuth('signin')}>
            Sign in
          </button>
        </div>
      </section>
      </div>
    </>
  );
}
