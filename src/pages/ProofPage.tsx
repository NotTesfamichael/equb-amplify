import { ProofSkeleton } from '../components/Skeleton';
import { useEffect, useState } from 'react';
import type { DrawProof } from '../../shared/model';
import { DrawCheck } from '../components/DrawCheck';
import { Am, Mark, Notice } from '../components/ui';
import { birr, ethDate, ethDateAm, gregDate, shortHex } from '../lib/format';
import { proofLink, telegramShare, verifyLink } from '../lib/share';
import { store } from '../store';

/** Public page for one draw: #/proof/<roundId>. Works without signing in. */
export function ProofPage({ roundId }: { roundId: string }) {
  const [proof, setProof] = useState<DrawProof | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    store.drawProof(roundId).then(setProof, (e) => setError(e instanceof Error ? e.message : String(e)));
  }, [roundId]);

  const name = (id: string) => proof?.eligible.find((m) => m.id === id)?.name ?? 'A member';
  const winner = proof?.winnerId ? name(proof.winnerId) : null;

  return (
    <div className="welcome proof-page">
      <div className="welcome-inner">
        <header className="welcome-head">
          <a className="brand big" href="#/" aria-label="Equb home">
            <Mark size={40} />
            <span>
              Equb <Am>ዕቁብ</Am>
            </span>
          </a>
        </header>

        {error && <Notice kind="error">{error}</Notice>}
        {!proof && !error && <ProofSkeleton />}

        {proof && (
          <>
            <section className="welcome-hero">
              <h1>
                {winner ? `${winner} won round ${proof.roundNumber}` : `Round ${proof.roundNumber} has not been drawn yet`}
                <Am block>{winner ? `የ${proof.roundNumber}ኛ ዙር ዕጣ ውጤት` : `የ${proof.roundNumber}ኛ ዙር ዕጣ ገና አልወጣም`}</Am>
              </h1>
              <p>
                {proof.equbName}, round {proof.roundNumber} of {proof.totalRounds}, pot {birr(proof.pot)} birr. Due {ethDate(proof.dueDate)}{' '}
                <Am>{ethDateAm(proof.dueDate)}</Am> ({gregDate(proof.dueDate)}).
              </p>
              {winner && (
                <p>
                  {proof.payoutConfirmedAt
                    ? `The pot was handed over and confirmed on ${gregDate(proof.payoutConfirmedAt.slice(0, 10))}.`
                    : 'The handover of the pot has not been confirmed yet.'}
                </p>
              )}
            </section>

            <section className="panel proof">
              <h2>
                Check this draw yourself <Am block>ዕጣውን እራስዎ ያረጋግጡ</Am>
              </h2>
              <p>
                When the round opened, a secret seed was sealed and only its fingerprint was posted. The seed decides the winner, so the result
                was fixed before anyone could know it. After the draw the seed is revealed, and your browser re-checks both steps below. Nothing
                here relies on trusting the organizer or this website.
              </p>
              <div className="fingerprint">
                <div className="muted">Seed fingerprint, posted when the round opened</div>
                <code className="hex wrap" title={proof.commitment}>
                  {proof.commitment}
                </code>
              </div>
              <h3>In the draw, in this order</h3>
              <ol className="elig">
                {[...proof.eligible].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((m, i) => (
                  <li key={m.id} className={proof.winnerId ? (m.id === proof.winnerId ? 'pick' : 'out') : ''}>
                    <span className="num">{i}</span> {m.name}
                  </li>
                ))}
              </ol>
              {proof.seed && proof.winnerId ? (
                <DrawCheck
                  seed={proof.seed}
                  equbId={proof.equbId}
                  roundNumber={proof.roundNumber}
                  eligibleIds={proof.eligible.map((m) => m.id)}
                  commitment={proof.commitment}
                  prevHash={proof.prevHash}
                  winnerId={proof.winnerId}
                  name={name}
                />
              ) : (
                <Notice>
                  The seed ({shortHex(proof.commitment)}) stays sealed until the draw. Open this page again afterwards to check the result.
                </Notice>
              )}
              <div className="actions-row">
                <a
                  className="btn"
                  href={telegramShare(proofLink(roundId), winner ? `${proof.equbName}: ${winner} won round ${proof.roundNumber}. Check the draw:` : `${proof.equbName}: round ${proof.roundNumber} draw`)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Share on Telegram
                </a>
                {proof.seed && proof.winnerId && (
                  <a
                    className="btn ghost"
                    href={verifyLink({
                      seed: proof.seed,
                      equbId: proof.equbId,
                      roundNumber: proof.roundNumber,
                      commitment: proof.commitment,
                      prevHash: proof.prevHash,
                      winnerId: proof.winnerId,
                      eligible: proof.eligible.map((m) => ({ id: m.id, name: m.name })),
                    })}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Verify independently <Am>ለብቻው ያረጋግጡ</Am>
                  </a>
                )}
                <a className="btn ghost" href="#/">
                  Run your own equb
                </a>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
