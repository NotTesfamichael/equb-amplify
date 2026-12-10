import { useState } from 'react';
import { Am, Field, Notice } from '../components/ui';
import { go, useAction } from '../lib/hooks';
import { store } from '../store';
import type { Me } from '../store/types';

/** Landing page for an invite link: #/join/CODE */
export function JoinPage({ me, code }: { me: Me; code: string }) {
  const [displayName, setDisplayName] = useState(me.name);
  const { busy, error, run } = useAction();
  return (
    <div className="page narrow">
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => go(`/e/${await store.joinEqub(code, displayName)}/home`));
        }}
      >
        <h1>
          You're invited to an equb <Am block>ወደ ዕቁብ ተጋብዘዋል</Am>
        </h1>
        <p>
          Invite code <b className="code">{code}</b>
        </p>
        <Field label="Your name, as members see it" am="ስምዎ">
          <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} />
        </Field>
        {error && <Notice kind="error">{error}</Notice>}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? 'Joining…' : 'Join the equb'}
        </button>
      </form>
    </div>
  );
}
