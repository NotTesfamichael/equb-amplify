import { EqubCardsSkeleton } from '../components/Skeleton';
import { useEffect, useState } from 'react';
import type { Equb, Frequency } from '../../shared/model';
import { Am, Field, Notice } from '../components/ui';
import { birr, ethDate, FREQ, gregDate, todayIso } from '../lib/format';
import { go, useAction } from '../lib/hooks';
import { store } from '../store';
import type { Me } from '../store/types';

export function EqubList({ me }: { me: Me }) {
  const [equbs, setEqubs] = useState<Equb[] | null>(() => store.cachedEqubs?.(me.userId) ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    store.listEqubs().then(setEqubs, (e) => setError(String(e?.message ?? e)));
  }, []);

  return (
    <div className="page">
      <header className="page-head">
        <h1>
          Your equbs <Am block>የእርስዎ ዕቁቦች</Am>
        </h1>
      </header>

      {error && <Notice kind="error">{error}</Notice>}
      {!equbs && !error && <EqubCardsSkeleton />}
      {equbs && equbs.length === 0 && (
        <Notice>You are not in an equb yet. Start one below, or join with the code your organizer sent you.</Notice>
      )}
      {equbs && equbs.length > 0 && (
        <ul className="equb-cards">
          {equbs.map((e) => (
            <li key={e.id}>
              <a className="equb-card" href={`#/e/${e.id}/home`}>
                <span className="equb-card-name">{e.name}</span>
                <span className="equb-card-meta">
                  {birr(e.amount)} birr {FREQ[e.frequency].en}
                </span>
                <span className={`pill ${e.status}`}>{e.status === 'forming' ? 'Taking members' : e.status === 'running' ? 'Running' : 'Finished'}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      <div className="two-col">
        <CreateEqub me={me} />
        <JoinEqub me={me} />
      </div>
    </div>
  );
}

function nextMonthIso() {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}

function CreateEqub({ me }: { me: Me }) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('1000');
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [startDate, setStartDate] = useState(nextMonthIso());
  const [drawHour, setDrawHour] = useState('18');
  const [lateFine, setLateFine] = useState('0');
  const [displayName, setDisplayName] = useState(me.name);
  const { busy, error, run } = useAction();

  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          const id = await store.createEqub({ name, amount: Number(amount), frequency, startDate, drawHour: Number(drawHour), lateFine: Number(lateFine) || 0, displayName });
          go(`/e/${id}/members`);
        });
      }}
    >
      <h2>
        Start an equb <Am block>አዲስ ዕቁብ ይጀምሩ</Am>
      </h2>
      <p className="muted">You will be the organizer: you check payments and run each draw.</p>
      <Field label="Name" am="ስም">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bole Office Equb" maxLength={80} />
      </Field>
      <div className="row-2">
        <Field label="Each member pays (birr)" am="መዋጮ">
          <input required inputMode="numeric" type="number" min={10} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="How often" am="በየስንት ጊዜ">
          <select value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
            <option value="weekly">Weekly</option>
            <option value="biweekly">Every two weeks</option>
            <option value="monthly">Monthly</option>
          </select>
        </Field>
      </div>
      <div className="row-2">
        <Field label="First due date" am="የመጀመሪያ ቀን" hint={startDate ? `${ethDate(startDate)} (${gregDate(startDate)})` : undefined}>
          <input required type="date" min={todayIso()} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </Field>
        <Field label="Draw time" am="የዕጣ ሰዓት">
          <select value={drawHour} onChange={(e) => setDrawHour(e.target.value)}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {`${h % 12 || 12}:00 ${h < 12 ? 'am' : 'pm'}`}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field
        label="Late fine (birr, optional)"
        am="የመዘግየት ቅጣት"
        hint="Charged once per round to anyone who pays after the due date. 0 for none. Collected outside the app, like the payments."
      >
        <input inputMode="numeric" type="number" min={0} step={1} value={lateFine} onChange={(e) => setLateFine(e.target.value)} />
      </Field>
      <Field label="Your name, as members see it" am="ስምዎ">
        <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      <button className="btn primary" type="submit" disabled={busy}>
        {busy ? 'Starting…' : 'Start the equb'}
      </button>
    </form>
  );
}

function JoinEqub({ me }: { me: Me }) {
  const [code, setCode] = useState('');
  const [displayName, setDisplayName] = useState(me.name);
  const { busy, error, run } = useAction();
  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => go(`/e/${await store.joinEqub(code, displayName)}/home`));
      }}
    >
      <h2>
        Join an equb <Am block>ዕቁብ ይቀላቀሉ</Am>
      </h2>
      <p className="muted">Ask your organizer for the six-letter invite code.</p>
      <Field label="Invite code" am="የመግቢያ ኮድ">
        <input
          required
          className="code-input"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          placeholder="MRKT24"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </Field>
      <Field label="Your name, as members see it" am="ስምዎ">
        <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      <button className="btn" type="submit" disabled={busy || code.length < 6}>
        {busy ? 'Joining…' : 'Join'}
      </button>
    </form>
  );
}
