import { useState } from 'react';
import type { Round } from '../../shared/model';
import { birr, firstName, gregDate } from '../lib/format';
import { useAction } from '../lib/hooks';
import { store } from '../store';
import type { EqubCtx } from '../pages/EqubView';
import { Am, Notice } from './ui';
import { ReceiptImage } from './ReceiptImage';

/**
 * Closes the loop after a draw: the winner says the pot reached them (the
 * organizer can record it for them, e.g. a cash handover), optionally attaching
 * a receipt as proof the pot was handed over.
 */
export function Payout({ ctx, round, pot }: { ctx: EqubCtx; round: Round; pot: number }) {
  const confirm = useAction();
  const upload = useAction();
  const [receiptKey, setReceiptKey] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const { bundle, self, isOrganizer } = ctx;
  if (round.status !== 'drawn' || !round.winnerMemberId) return null;
  const winner = bundle.members.find((m) => m.id === round.winnerMemberId);
  const isWinner = self.id === round.winnerMemberId;

  if (round.payoutConfirmedAt) {
    const by = bundle.members.find((m) => m.id === round.payoutConfirmedBy);
    const byWho = !by || by.id === round.winnerMemberId ? (isWinner ? 'you' : firstName(winner?.displayName ?? 'the winner')) : `${firstName(by.displayName)} (organizer)`;
    return (
      <div className="payout">
        <Notice kind="ok">
          Pot received: confirmed by {byWho} on {gregDate(round.payoutConfirmedAt.slice(0, 10))}. <Am>ዕቁቡ ተረክቧል</Am>
        </Notice>
        {round.payoutReceiptKey && (
          <div className="payout-proof">
            <div className="muted payout-proof-label">Handover receipt <Am>የርክክብ ደረሰኝ</Am></div>
            <ReceiptImage receiptKey={round.payoutReceiptKey} alt="Payout handover receipt" />
          </div>
        )}
      </div>
    );
  }

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    void upload.run(async () => {
      setReceiptKey(await store.uploadReceipt(f));
    });
  };

  return (
    <div className="payout">
      {isWinner ? (
        <p>Once all {birr(pot)} birr has reached you, confirm it so every member can see the round is settled.</p>
      ) : (
        <p className="muted">Waiting for {firstName(winner?.displayName ?? 'the winner')} to confirm they received the {birr(pot)} birr.</p>
      )}
      {(isWinner || isOrganizer) && (
        <>
          <label className="payout-attach">
            <span>{receiptKey ? `Receipt attached: ${fileName}` : upload.busy ? 'Uploading…' : 'Attach the handover receipt (optional)'} </span>
            <input type="file" accept="image/*" onChange={onFile} disabled={upload.busy} />
          </label>
          {upload.error && <Notice kind="error">{upload.error}</Notice>}
          <button
            className="btn primary"
            type="button"
            disabled={confirm.busy || upload.busy}
            onClick={() => void confirm.run(() => store.confirmPayout(round.id, receiptKey ?? undefined).then(ctx.reload))}
          >
            {isWinner ? 'I received the pot' : `Mark as handed to ${firstName(winner?.displayName ?? 'the winner')}`} <Am>{isWinner ? 'ዕቁቡን ተቀብያለሁ' : 'ተረክቧል'}</Am>
          </button>
        </>
      )}
      {confirm.error && <Notice kind="error">{confirm.error}</Notice>}
    </div>
  );
}
