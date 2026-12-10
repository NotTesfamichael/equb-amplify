import { useState } from 'react';
import { finesFor, potFor, type Contribution } from '../../shared/model';
import { PrintSheet } from '../components/PrintSheet';
import { ReviewPayment } from '../components/ReviewPayment';
import { Am } from '../components/ui';
import { birr, ethDate, firstName, METHOD } from '../lib/format';
import { LedgerGrid } from '../themes';
import type { EqubCtx } from './EqubView';

export function LedgerTab({ ctx }: { ctx: EqubCtx }) {
  const { bundle, isOrganizer } = ctx;
  const [reviewing, setReviewing] = useState<Contribution | null>(null);
  const confirmed = bundle.contributions.filter((c) => c.status === 'confirmed');
  const collected = confirmed.reduce((s, c) => s + c.amount, 0);
  const drawn = bundle.rounds.filter((r) => r.status === 'drawn');
  const paidOut = drawn.length * potFor(bundle.equb, bundle.members);
  const pending = bundle.contributions.filter((c) => c.status === 'pending');
  const name = (id: string) => bundle.members.find((m) => m.id === id)?.displayName ?? '?';
  const fines = finesFor(bundle, ctx.today);
  const fineTotal = fines.reduce((s, f) => s + f.amount, 0);
  const finesBy = [...new Set(fines.map((f) => f.memberId))].map((id) => ({
    id,
    rounds: fines.filter((f) => f.memberId === id).map((f) => f.roundNumber),
    total: fines.filter((f) => f.memberId === id).reduce((s, f) => s + f.amount, 0),
  }));

  return (
    <div className="page ledger-page">
      <header className="page-head">
        <h1>
          Ledger <Am block>መዝገብ</Am>
        </h1>
        <p className="muted">Every member sees the same record. Nobody can change a payment once the organizer has checked it.</p>
        <button className="btn small" type="button" onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </header>

      <div className="stat-row">
        <div className="stat">
          <span className="num">{birr(collected)}</span>
          <span>birr confirmed so far</span>
        </div>
        <div className="stat">
          <span className="num">{drawn.length}</span>
          <span>of {bundle.members.length} pots handed out</span>
        </div>
        <div className="stat">
          <span className="num">{birr(paidOut)}</span>
          <span>birr paid to winners</span>
        </div>
      </div>

      <section className="panel ledger-panel">
        <div className="legend">
          <span className="lg paid">Paid</span>
          <span className="lg pending">Waiting for a check</span>
          <span className="lg late">Late</span>
          <span className="lg due">Not paid yet</span>
          <span className="lg won">Won the pot</span>
        </div>
        <LedgerGrid ctx={ctx} />
        <ol className="winners">
          {drawn
            .sort((a, b) => a.number - b.number)
            .map((r) => (
              <li key={r.id}>
                <span className="num">{r.number}</span>
                {firstName(name(r.winnerMemberId!))}
              </li>
            ))}
        </ol>
      </section>

      {!!bundle.equb.lateFine && (
        <section className="panel">
          <h2>
            Late fines <Am block>የመዘግየት ቅጣት</Am>
          </h2>
          <p className="muted">
            {birr(bundle.equb.lateFine)} birr for each round paid after its due date. Paid outside the app, like the payments.
          </p>
          {finesBy.length ? (
            <ul className="history">
              {finesBy.map((f) => (
                <li key={f.id}>
                  <span>{name(f.id)}</span>
                  <span>
                    {f.rounds.length === 1 ? 'Round' : 'Rounds'} {f.rounds.join(', ')}
                  </span>
                  <span className="num">{birr(f.total)} birr</span>
                </li>
              ))}
              <li>
                <b>Total</b>
                <span />
                <b className="num">{birr(fineTotal)} birr</b>
              </li>
            </ul>
          ) : (
            <p>Nobody owes a fine. Everyone has paid on time so far.</p>
          )}
        </section>
      )}

      {pending.length > 0 && (
        <section className="panel">
          <h2>
            Waiting for a check <Am block>ማረጋገጫ የሚጠብቁ</Am>
          </h2>
          <ul className="history">
            {pending.map((c) => (
              <li key={c.id}>
                <span>{name(c.memberId)}</span>
                <span>Round {bundle.rounds.find((r) => r.id === c.roundId)?.number}</span>
                <span className="num">{birr(c.amount)} birr</span>
                <span>
                  {METHOD[c.method]}, {ethDate(c.paidOn)}
                </span>
                {isOrganizer && (
                  <button className="btn small primary" type="button" onClick={() => setReviewing(c)}>
                    Check
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <PrintSheet ctx={ctx} />
      {reviewing && <ReviewPayment ctx={ctx} contribution={reviewing} onClose={() => setReviewing(null)} />}
    </div>
  );
}
