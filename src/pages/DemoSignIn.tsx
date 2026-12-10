import { useEffect, useState } from 'react';
import { Am, Avatar, Field, Mark } from '../components/ui';
import { ModeToggle } from '../components/ModeToggle';
import { threadFor } from '../lib/threads';
import { demoUsers, resetDemo, signInDemo, signUpDemo } from '../store/demo';

export function DemoSignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [users, setUsers] = useState<{ userId: string; name: string }[]>([]);
  const [name, setName] = useState('');

  useEffect(() => {
    void demoUsers().then(setUsers);
  }, []);

  const pick = (userId: string) => {
    signInDemo(userId);
    onSignedIn();
  };

  return (
    <div className="welcome">
      <div className="welcome-inner">
        <header className="welcome-head">
          {/* Leaves the offline demo for the real home page (no ?demo). */}
          <a className="brand big" href="/" aria-label="Equb home">
            <Mark size={40} />
            <span>
              Equb <Am>ዕቁብ</Am>
            </span>
          </a>
          <ModeToggle />
        </header>

        <section className="welcome-hero">
          <h1>
            Your equb's notebook, shared with every member.
            <Am block>የዕቁብዎ መዝገብ ፣ ለሁሉም አባላት ግልጽ</Am>
          </h1>
          <p>
            Members pay each other the way they always have, by Telebirr, CBE or cash. Equb keeps the record everyone can see, reads receipts for
            you, and runs a draw nobody can rig, not even the organizer.
          </p>
        </section>

        <section className="welcome-pick" aria-labelledby="pick-h">
          <h2 id="pick-h">
            Try the demo as a member of Merkato Traders Equb <Am block>ማሳያውን እንደ አንድ አባል ይሞክሩ</Am>
          </h2>
          <p className="muted">
            Almaz is the organizer: she checks payments and runs the draw. Open a second window as another member to watch the draw live in both.
          </p>
          <ul className="people">
            {users.slice(0, 12).map((u, i) => (
              <li key={u.userId}>
                <button type="button" className="person" onClick={() => pick(u.userId)}>
                  <Avatar name={u.name} color={threadFor(i).color} />
                  <span>
                    {u.name}
                    {i === 0 && <small>Organizer</small>}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <form
            className="new-person"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              void signUpDemo(name).then(onSignedIn);
            }}
          >
            <Field label="Or start as yourself" am="ወይም በራስዎ ስም ይጀምሩ" hint="You can create your own equb and invite people with its code.">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" maxLength={60} />
            </Field>
            <button className="btn primary" type="submit" disabled={!name.trim()}>
              Continue
            </button>
          </form>

          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              void resetDemo().then(() => demoUsers().then(setUsers));
            }}
          >
            Reset the demo data
          </button>
        </section>
      </div>
    </div>
  );
}
