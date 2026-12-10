import { useEffect, useState } from 'react';
import { verifyDraw, type DrawResult } from '../../shared/draw';
import { Notice } from './ui';

export interface DrawCheckProps {
  seed: string;
  equbId: string;
  roundNumber: number;
  eligibleIds: string[];
  commitment: string;
  prevHash?: string | null;
  winnerId: string;
  name: (memberId: string) => string;
}

/** Re-runs both steps of a draw in this browser and shows the working. */
export function DrawCheck(p: DrawCheckProps) {
  const [res, setRes] = useState<{ commitmentOk: boolean; winnerOk: boolean; result: DrawResult } | null>(null);
  const key = `${p.seed}|${p.equbId}|${p.roundNumber}|${p.eligibleIds.join(',')}|${p.commitment}|${p.prevHash ?? ''}|${p.winnerId}`;
  useEffect(() => {
    void verifyDraw({
      seed: p.seed,
      equbId: p.equbId,
      roundNumber: p.roundNumber,
      eligibleIds: p.eligibleIds,
      commitment: p.commitment,
      prevHash: p.prevHash,
      claimedWinnerId: p.winnerId,
    }).then(setRes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!res) return null;
  const ok = res.commitmentOk && res.winnerOk;
  return (
    <div className="verify">
      <div className="fingerprint">
        <div className="muted">The seed, revealed after the draw</div>
        <code className="hex wrap">{p.seed}</code>
      </div>
      <details open>
        <summary>Check it yourself</summary>
        <ol className="steps">
          <li>
            SHA-256 of {p.prevHash ? <>the seed bound to the previous round&rsquo;s chain hash (<code>seed|prevHash</code>)</> : 'the seed'} is{' '}
            <code className="wrap">{p.commitment}</code>.{' '}
            <span className={res.commitmentOk ? 'ok' : 'bad'}>{res.commitmentOk ? 'It matches the fingerprint posted before the draw.' : 'It does NOT match the posted fingerprint.'}</span>
            {p.prevHash && (
              <div className="muted chain-link">
                Linked to the previous round: <code className="wrap small">{p.prevHash}</code>
              </div>
            )}
          </li>
          <li>
            Join the seed, the equb, the round and the list above with <code>|</code> and hash it with SHA-256:
            <code className="wrap small">{res.result.message}</code>
            gives <code className="wrap">{res.result.digest}</code>
          </li>
          <li>
            Its first 16 characters, <code>{res.result.digest.slice(0, 16)}</code>, are the number <b>{BigInt(res.result.number).toLocaleString('en-US')}</b>.
          </li>
          <li>
            Divide by {res.result.sortedIds.length}, the number in the draw. The remainder is <b>{res.result.index}</b>, which is{' '}
            <b>{p.name(res.result.winnerId)}</b>.
          </li>
        </ol>
        <Notice kind={ok ? 'ok' : 'error'}>
          {ok ? `Checked in your browser just now: ${p.name(p.winnerId)} is the fair winner.` : 'This draw does not check out. Tell the other members.'}
        </Notice>
      </details>
    </div>
  );
}
