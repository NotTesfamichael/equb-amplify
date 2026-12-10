import { useState } from 'react';
import type { Contribution } from '../../shared/model';
import { birr, ethDate, gregDate, METHOD } from '../lib/format';
import { useAction } from '../lib/hooks';
import type { EqubCtx } from '../pages/EqubView';
import { store } from '../store';
import { ReceiptImage } from './ReceiptImage';
import { Am, Field, Modal, Notice } from './ui';

/** The organizer's check of one payment: what the member entered, what the receipt says, and whether they agree. */
export function ReviewPayment({ ctx, contribution: c, onClose }: { ctx: EqubCtx; contribution: Contribution; onClose: () => void }) {
  const member = ctx.bundle.members.find((m) => m.id === c.memberId);
  const round = ctx.bundle.rounds.find((r) => r.id === c.roundId);
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  const ai = c.aiRead;
  const expected = ctx.bundle.equb.amount;
  const checks = [
    { ok: c.amount === expected, text: c.amount === expected ? `Amount matches the ${birr(expected)} birr due` : `Amount is ${birr(c.amount)} birr, ${birr(expected)} is due` },
    ...(ai
      ? [
          { ok: ai.amount === c.amount, text: ai.amount === c.amount ? 'The receipt shows the same amount' : `The receipt shows ${ai.amount == null ? 'no readable amount' : birr(ai.amount) + ' birr'}` },
          { ok: !!ai.reference && ai.reference === c.reference, text: ai.reference && ai.reference === c.reference ? 'Reference matches the receipt' : 'Reference differs from the receipt' },
        ]
      : []),
    ...(c.reference && ctx.bundle.contributions.some((o) => o.id !== c.id && o.reference === c.reference && o.status !== 'rejected')
      ? [{ ok: false, text: 'This reference was already used for another payment' }]
      : []),
  ];

  const decide = (decision: 'confirmed' | 'rejected') =>
    void run(async () => {
      await store.reviewPayment(c.id, decision, note);
      onClose();
    });

  return (
    <Modal title={`Check ${member?.displayName ?? 'payment'}`} onClose={onClose}>
      <div className="review">
        {c.receiptKey && <ReceiptImage receiptKey={c.receiptKey} alt={`Receipt from ${member?.displayName}`} />}
        <div>
          <dl className="fields">
            <dt>Round</dt>
            <dd>{round ? `${round.number}, due ${ethDate(round.dueDate)}` : '?'}</dd>
            <dt>Amount</dt>
            <dd className="num">{birr(c.amount)} birr</dd>
            <dt>Paid by</dt>
            <dd>{METHOD[c.method]}</dd>
            <dt>Reference</dt>
            <dd className="mono">{c.reference ?? 'None (cash)'}</dd>
            <dt>Date</dt>
            <dd>
              {ethDate(c.paidOn)} <small>{gregDate(c.paidOn)}</small>
            </dd>
          </dl>
          <ul className="checks">
            {checks.map((k) => (
              <li key={k.text} className={k.ok ? 'ok' : 'bad'}>
                {k.text}
              </li>
            ))}
            {!ai && c.method !== 'cash' && <li className="bad">No receipt was read for this payment</li>}
            {ai?.notes && <li className="bad">{ai.notes}</li>}
          </ul>
        </div>
      </div>
      <Field label="Note to the member (optional)" am="ማስታወሻ">
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Reference doesn't match, send the right receipt" />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="actions-row">
        <button className="btn primary" type="button" disabled={busy} onClick={() => decide('confirmed')}>
          Confirm payment <Am>አረጋግጥ</Am>
        </button>
        <button className="btn danger" type="button" disabled={busy} onClick={() => decide('rejected')}>
          Not received
        </button>
      </div>
    </Modal>
  );
}
