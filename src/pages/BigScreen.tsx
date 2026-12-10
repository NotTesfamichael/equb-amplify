import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import { potFor } from '../../shared/model';
import { ethiopianClock } from '../../shared/ethiopian';
import { Am, Mark, Notice } from '../components/ui';
import { announceWinner, confettiBurst } from '../lib/celebrate';
import { birr, ethDate, ethDateAm, gregDate, hourLabel } from '../lib/format';
import { useAction } from '../lib/hooks';
import { appLink, proofLink } from '../lib/share';
import { store } from '../store';
import { DrawStage } from '../themes';
import type { EqubCtx } from './EqubView';

/** For a TV or projector at the equb's meeting: the draw, big, plus a QR code for phones in the room. */
export function BigScreen({ ctx }: { ctx: EqubCtx }) {
  const { bundle, round, isOrganizer, summary } = ctx;
  const { equb } = bundle;
  const membersKey = bundle.members.map((m) => `${m.id}:${m.displayName}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const members = useMemo(() => [...bundle.members].sort((a, b) => a.position - b.position), [membersKey]);
  const eligibleKey = round?.eligibleIds.join('|') ?? '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const eligibleIds = useMemo(() => round?.eligibleIds ?? [], [eligibleKey]);
  const pot = potFor(equb, bundle.members);
  const drawn = round?.status === 'drawn' && !!round.winnerMemberId;
  const start = useAction();

  // Animate when the round flips to drawn while this screen is open.
  // A cached copy saying "open" doesn't count: the round may have been drawn since.
  const wasOpen = useRef(round?.status === 'open' && !bundle.fromCache);
  const [play, setPlay] = useState(false);
  const [revealed, setRevealed] = useState(drawn);
  useEffect(() => {
    if (drawn && wasOpen.current) {
      wasOpen.current = false;
      setRevealed(false);
      setPlay(true);
    } else if (drawn && !play) {
      // Drawn before we saw it open (e.g. the cached copy was older): just show it.
      setRevealed(true);
    }
    if (round?.status === 'open' && !bundle.fromCache) wasOpen.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn, round?.status, round?.id, bundle.fromCache]);

  // What the room's phones should open.
  const qr =
    equb.status === 'forming'
      ? { url: appLink(`/join/${equb.inviteCode}`), label: 'Scan to join', am: 'ለመቀላቀል ይቃኙ' }
      : drawn && round
        ? { url: proofLink(round.id), label: 'Scan to check the draw yourself', am: 'ዕጣውን ያረጋግጡ' }
        : { url: appLink(`/e/${equb.id}/draw`), label: 'Scan to watch on your phone', am: 'በስልክዎ ይመልከቱ' };
  const [qrSvg, setQrSvg] = useState('');
  useEffect(() => {
    void QRCode.toString(qr.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#15171a', light: '#ffffff' } }).then(setQrSvg);
  }, [qr.url]);

  const winner = members.find((m) => m.id === round?.winnerMemberId);

  // When the winner is revealed on the big screen: confetti and a spoken announcement, once.
  const celebrated = useRef(false);
  useEffect(() => {
    if (drawn && revealed && winner && !celebrated.current) {
      celebrated.current = true;
      confettiBurst();
      announceWinner(`And the winner of round ${round!.number} is ${winner.displayName}. ${winner.displayName} wins ${birr(pot)} birr.`);
    }
    if (!drawn) celebrated.current = false;
  }, [drawn, revealed, winner, round, pot]);

  const exit = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    location.hash = `#/e/${equb.id}/draw`;
  };

  return (
    <div className="big-screen">
      <header className="bs-head">
        <a className="bs-brand" href="#/" aria-label="Equb home">
          <Mark size={34} /> Equb <Am>ዕቁብ</Am>
        </a>
        <div className="bs-title">
          <h1>{equb.name}</h1>
          {round ? (
            <p>
              Round {round.number} of {members.length}, {ethDate(round.dueDate)} <Am>{ethDateAm(round.dueDate)}</Am> ({gregDate(round.dueDate)}),{' '}
              {hourLabel(equb.drawHour)} <Am>{ethiopianClock(equb.drawHour)}</Am>
            </p>
          ) : (
            <p>
              {members.length} {members.length === 1 ? 'member' : 'members'} so far. Invite code <b className="code">{equb.inviteCode}</b>
            </p>
          )}
        </div>
        <div className="bs-tools">
          <button className="btn small" type="button" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}>
            Full screen
          </button>
          <button className="btn small" type="button" onClick={exit}>
            Close
          </button>
        </div>
      </header>

      <main className="bs-main">
        <section className="bs-stage">
          <div className="bs-pot">
            <span className="num">{birr(pot)}</span> birr
          </div>
          {round ? (
            <DrawStage
              key={round.id}
              members={members}
              eligibleIds={eligibleIds}
              winnerId={drawn ? round.winnerMemberId! : null}
              play={play}
              pot={pot}
              roundNumber={round.number}
              onDone={() => {
                setRevealed(true);
                setPlay(false);
              }}
            />
          ) : (
            <div className="bs-waiting">The draw starts once the organizer opens round 1.</div>
          )}
          <div className="bs-result" role="status">
            {drawn && revealed && winner ? (
              <>
                <b>{winner.displayName}</b> wins {birr(pot)} birr <Am>{birr(pot)} ብር ደርሷቸዋል</Am>
              </>
            ) : drawn ? (
              'Drawing…'
            ) : round ? (
              `${eligibleIds.length} in the draw. ${summary ? `${summary.paid} of ${summary.total} paid this round.` : ''}`
            ) : null}
          </div>
          {isOrganizer && round?.status === 'open' && (
            <div className="bs-start">
              <button className="btn primary big" type="button" disabled={start.busy} onClick={() => void start.run(() => store.runDraw(round.id))}>
                {start.busy ? 'Drawing…' : 'Start the draw'} <Am>ዕጣውን ጀምር</Am>
              </button>
              {start.error && <Notice kind="error">{start.error}</Notice>}
            </div>
          )}
        </section>

        <aside className="bs-qr">
          <div className="bs-qr-code" dangerouslySetInnerHTML={{ __html: qrSvg }} role="img" aria-label={qr.label} />
          <p>
            {qr.label} <Am block>{qr.am}</Am>
          </p>
        </aside>
      </main>
    </div>
  );
}
