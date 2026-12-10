import { useEffect, useMemo, useState } from 'react';
import { contributionFor, type PayMethod, type ReceiptRead } from '../../shared/model';
import { Am, Field, Notice } from '../components/ui';
import { birr, ethDate, gregDate, METHOD, todayIso } from '../lib/format';
import { useAction } from '../lib/hooks';
import { store } from '../store';
import type { EqubCtx } from './EqubView';

export function PayTab({ ctx }: { ctx: EqubCtx }) {
  const { bundle, self, isOrganizer, organizer } = ctx;
  const { equb } = bundle;

  // Rounds this member still owes, oldest first.
  const owed = useMemo(
    () =>
      [...bundle.rounds]
        .sort((a, b) => a.number - b.number)
        .filter((r) => {
          const c = contributionFor(bundle.contributions, r.id, self.id);
          return !c || c.status === 'rejected';
        }),
    [bundle, self.id],
  );
  const mine = useMemo(
    () => bundle.contributions.filter((c) => c.memberId === self.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [bundle.contributions, self.id],
  );

  const [roundId, setRoundId] = useState(owed[0]?.id ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [receiptKey, setReceiptKey] = useState<string | null>(null);
  const [ai, setAi] = useState<ReceiptRead | null>(null);
  const [aiState, setAiState] = useState<'idle' | 'reading' | 'done' | 'unavailable' | 'failed'>('idle');
  const [amount, setAmount] = useState(String(equb.amount));
  const [method, setMethod] = useState<PayMethod>('telebirr');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [sent, setSent] = useState(false);
  const upload = useAction();
  const submit = useAction();

  useEffect(() => {
    if (!roundId && owed[0]) setRoundId(owed[0].id);
  }, [owed, roundId]);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const onFile = async (f: File | null) => {
    setFile(f);
    setAi(null);
    setReceiptKey(null);
    setAiState('idle');
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f ? URL.createObjectURL(f) : null);
    if (!f) return;
    await upload.run(async () => {
      const key = await store.uploadReceipt(f);
      setReceiptKey(key);
      setAiState('reading');
      try {
        const read = await store.readReceipt(key);
        if (!read) return setAiState('unavailable');
        setAi(read);
        setAiState('done');
        if (read.amount != null) setAmount(String(read.amount));
        if (read.reference) setReference(read.reference);
        if (read.paidOn) setPaidOn(read.paidOn);
        if (read.method) setMethod(read.method);
      } catch {
        setAiState('failed');
      }
    });
  };

  if (sent) {
    return (
      <div className="page narrow">
        <section className="panel">
          <h1>
            {isOrganizer ? 'Payment saved' : 'Sent for checking'} <Am block>{isOrganizer ? 'ክፍያው ተመዝግቧል' : 'ለማረጋገጫ ተልኳል'}</Am>
          </h1>
          <p>
            {isOrganizer
              ? 'Your own payment is on the ledger now.'
              : `${organizer?.displayName ?? 'The organizer'} will check it against the money received. You'll see it turn to paid on the ledger.`}
          </p>
          <div className="actions-row">
            <a className="btn primary" href={`#/e/${equb.id}/home`}>
              Back to the equb
            </a>
            <button className="btn" type="button" onClick={() => location.reload()}>
              Log another payment
            </button>
          </div>
        </section>
      </div>
    );
  }

  const round = bundle.rounds.find((r) => r.id === roundId);
  const amountNum = Number(amount);

  return (
    <div className="page pay-page">
      <header className="page-head">
        <h1>
          Log a payment <Am block>ክፍያ ይመዝግቡ</Am>
        </h1>
        <p className="muted">
          Pay {organizer && organizer.id !== self.id ? organizer.displayName : 'the pot'} the usual way, then add the receipt here. Equb never moves money.
        </p>
      </header>

      {owed.length === 0 ? (
        <Notice kind="ok">You're up to date: every round so far has your payment.</Notice>
      ) : (
        <form
          className="pay-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void submit.run(async () => {
              await store.logPayment({ equbId: equb.id, roundId, amount: amountNum, method, reference, paidOn, receiptKey, aiRead: ai });
              setSent(true);
            });
          }}
        >
          <section className="panel">
            <h2>
              1. The receipt <Am>ደረሰኝ</Am>
            </h2>
            <div className="drop">
              <div className={`shot${aiState === 'reading' ? ' scanning' : ''}`}>
                {preview ? <img src={preview} alt="Your receipt" /> : <span className="muted">No receipt yet</span>}
                {aiState === 'reading' && <span className="scan" aria-hidden="true" />}
              </div>
              <div>
                <p className="muted">A screenshot of the Telebirr or bank message, or a photo of the slip. JPG or PNG, up to 5 MB.</p>
                <input id="receipt" className="file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void onFile(e.target.files?.[0] ?? null)} />
                <label htmlFor="receipt" className="btn">
                  {file ? 'Choose another' : 'Choose a receipt'}
                </label>
                {upload.busy && aiState !== 'reading' && <p className="muted">Uploading…</p>}
                {aiState === 'reading' && <p className="muted">Reading the receipt…</p>}
                {aiState === 'done' && ai && (
                  <Notice kind={ai.confidence === 'low' ? 'warn' : 'ok'}>
                    Read from your receipt{ai.confidence !== 'high' ? ', check each field' : ''}. {ai.notes}
                  </Notice>
                )}
                {aiState === 'unavailable' && <Notice>Receipt reading runs on the deployed app. In the demo, type the details below.</Notice>}
                {aiState === 'failed' && <Notice kind="warn">We couldn't read this receipt. Type the details below.</Notice>}
                {upload.error && <Notice kind="error">{upload.error}</Notice>}
              </div>
            </div>
          </section>

          <section className="panel">
            <h2>
              2. The details <Am>ዝርዝር</Am>
            </h2>
            <Field label="Round" am="ዙር">
              <select value={roundId} onChange={(e) => setRoundId(e.target.value)}>
                {owed.map((r) => (
                  <option key={r.id} value={r.id}>
                    Round {r.number}, due {ethDate(r.dueDate)} ({gregDate(r.dueDate)})
                  </option>
                ))}
              </select>
            </Field>
            <div className="row-2">
              <Field label="Amount (birr)" am="መጠን" hint={amountNum && amountNum !== equb.amount ? `${birr(equb.amount)} birr is due each round.` : undefined}>
                <input required type="number" min={1} step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
              <Field label="Paid by" am="በምን">
                <select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
                  {(Object.keys(METHOD) as PayMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {METHOD[m]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="row-2">
              <Field label="Transaction reference" am="መለያ ቁጥር" hint={method === 'cash' ? 'Not needed for cash.' : 'As printed on the receipt.'}>
                <input
                  className="mono"
                  value={reference}
                  onChange={(e) => setReference(e.target.value.toUpperCase())}
                  required={method !== 'cash'}
                  maxLength={64}
                  placeholder="CHK7Q2LX91"
                  spellCheck={false}
                />
              </Field>
              <Field label="Date paid" am="የተከፈለበት ቀን" hint={paidOn ? ethDate(paidOn) : undefined}>
                <input required type="date" value={paidOn} max={todayIso()} onChange={(e) => setPaidOn(e.target.value)} />
              </Field>
            </div>
            {round && submit.error && <Notice kind="error">{submit.error}</Notice>}
            <button className="btn primary wide" type="submit" disabled={submit.busy || upload.busy}>
              {submit.busy ? 'Sending…' : isOrganizer ? 'Save my payment' : `Send to ${organizer?.displayName.split(' ')[0] ?? 'the organizer'} for checking`}
            </button>
          </section>
        </form>
      )}

      {mine.length > 0 && (
        <section className="panel">
          <h2>
            Your payments <Am block>የእርስዎ ክፍያዎች</Am>
          </h2>
          <ul className="history">
            {mine.map((c) => {
              const r = bundle.rounds.find((x) => x.id === c.roundId);
              return (
                <li key={c.id}>
                  <span>Round {r?.number}</span>
                  <span className="num">{birr(c.amount)} birr</span>
                  <span>{METHOD[c.method]}</span>
                  <span className={`pill ${c.status}`}>{c.status === 'confirmed' ? 'Paid' : c.status === 'pending' ? 'Waiting for a check' : 'Not accepted'}</span>
                  {c.note && <small className="muted">{c.note}</small>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
