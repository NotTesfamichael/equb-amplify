import { useEffect, useMemo, useRef, useState } from 'react';
import { drawInstant, isTrialEmail, potFor, type Round } from '../../shared/model';
import { ethiopianClock } from '../../shared/ethiopian';
import { Countdown } from '../components/Countdown';
import { DrawCheck } from '../components/DrawCheck';
import { Payout } from '../components/Payout';
import { drawLink, proofLink, telegramShare, verifyLink } from '../lib/share';
import { Am, Notice } from '../components/ui';
import { birr, ethDate, ethDateAm, firstName, gregDate, hourLabel, shortHex } from '../lib/format';
import { useAction } from '../lib/hooks';
import { store } from '../store';
import { DrawStage } from '../themes';
import type { EqubCtx } from './EqubView';

export function DrawTab({ ctx }: { ctx: EqubCtx }) {
  const { bundle } = ctx;
  const rounds = useMemo(() => [...bundle.rounds].sort((a, b) => b.number - a.number), [bundle.rounds]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const round = rounds.find((r) => r.id === selectedId) ?? ctx.round;

  if (!round) {
    return (
      <div className="page">
        <h1>
          The draw <Am block>ዕጣ</Am>
        </h1>
        <Notice>There is no round yet. The organizer opens round 1 once everyone has joined.</Notice>
      </div>
    );
  }

  return (
    <div className="page draw-page">
      <DrawRound key={round.id} ctx={ctx} round={round} />
      {rounds.length > 1 && (
        <section className="panel">
          <h2>
            Every draw so far <Am block>ያለፉ ዕጣዎች</Am>
          </h2>
          <ul className="draw-history">
            {rounds.map((r) => {
              const w = bundle.members.find((m) => m.id === r.winnerMemberId);
              return (
                <li key={r.id}>
                  <button type="button" className={r.id === round.id ? 'current' : ''} onClick={() => setSelectedId(r.id)} aria-pressed={r.id === round.id}>
                    <span className="num">{r.number}</span>
                    <span>{ethDate(r.dueDate)}</span>
                    <b>{w ? w.displayName : r.status === 'open' ? 'Not drawn yet' : ''}</b>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function DrawRound({ ctx, round }: { ctx: EqubCtx; round: Round }) {
  const { bundle, isOrganizer } = ctx;
  // Keyed on content, so a reload with the same people doesn't restart an animation.
  const membersKey = bundle.members.map((m) => `${m.id}:${m.displayName}:${m.position}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const members = useMemo(() => [...bundle.members].sort((a, b) => a.position - b.position), [membersKey]);
  const eligibleKey = round.eligibleIds.join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const eligibleIds = useMemo(() => round.eligibleIds, [eligibleKey]);
  const pot = potFor(bundle.equb, bundle.members);
  const start = useAction();
  const approve = useAction();
  const drawn = round.status === 'drawn' && !!round.winnerMemberId;

  // Play the animation for everyone who has the page open when the round flips
  // to drawn. Opening an already-drawn round shows the result straight away.
  // A cached copy saying "open" doesn't count: the round may have been drawn since.
  const wasOpen = useRef(round.status === 'open' && !bundle.fromCache);
  const [play, setPlay] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [revealed, setRevealed] = useState(drawn);
  const stageRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (drawn && wasOpen.current) {
      wasOpen.current = false;
      setRevealed(false);
      setPlay(true);
      // Bring the stage into view for everyone, wherever they had scrolled to.
      stageRef.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    } else if (drawn && !play) {
      // Drawn before we saw it open (e.g. the cached copy was older): just show it.
      setRevealed(true);
    }
    if (round.status === 'open' && !bundle.fromCache) wasOpen.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn, round.status, bundle.fromCache]);

  const winner = members.find((m) => m.id === round.winnerMemberId);
  const eligible = members.filter((m) => round.eligibleIds.includes(m.id));
  const unpaid = round.status === 'open' ? ctx.states.filter((s) => s.state !== 'paid').length : 0;
  const when = new Date(drawInstant(round.dueDate, bundle.equb.drawHour));
  const early = Date.now() < when.getTime();
  // An early draw (before the scheduled time) needs every member to agree first.
  const votes = (round.earlyDrawVotes ?? []).filter((v): v is string => !!v);
  const agreed = members.filter((m) => votes.includes(m.id));
  const allAgreed = members.length > 0 && agreed.length >= members.length;
  const iAgreed = votes.includes(ctx.self.id);
  // Try-it accounts and the offline demo skip the wait; the server (or demo store) agrees.
  const tryIt = store.mode === 'demo' || isTrialEmail(store.cachedMe?.()?.email);
  const mustAgree = early && !tryIt;

  return (
    <>
      <section className="draw-stage-card" ref={stageRef}>
        <div className="draw-head">
          <a className="btn small bs-open" href={`#/e/${bundle.equb.id}/screen`}>
            Show on a big screen
          </a>
          <div>
            <h1>
              Round {round.number} draw <Am block>የ{round.number}ኛ ዙር ዕጣ</Am>
            </h1>
            <div className="muted">
              {ethDate(round.dueDate)} <Am>{ethDateAm(round.dueDate)}</Am> · {gregDate(round.dueDate)}, {hourLabel(bundle.equb.drawHour)}
            </div>
          </div>
          <div className="draw-pot">
            <span className="num">{birr(pot)}</span> birr
            {round.status === 'open' && (
              <span className="live">
                <i /> Live
              </span>
            )}
          </div>
        </div>

        <DrawStage
          key={replayKey}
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

        <div className="draw-result" role="status">
          {drawn && revealed && winner ? (
            <>
              <div className="winner-name">{winner.displayName}</div>
              <div>
                wins {birr(pot)} birr <Am>{birr(pot)} ብር ደርሷቸዋል</Am>
              </div>
            </>
          ) : drawn ? (
            <div className="muted">Drawing…</div>
          ) : (
            <div className="muted">
              {eligible.length} in the draw.{' '}
              {members.length - eligible.length > 0 && `${members.length - eligible.length} already won and keep paying until the end.`}
            </div>
          )}
        </div>

        {round.status === 'open' && (
          <div className="draw-actions">
            {early && (
              <div className="draw-when">
                <div className="draw-when-label">
                  Draw at {hourLabel(bundle.equb.drawHour)} <Am>{ethiopianClock(bundle.equb.drawHour)}</Am>
                </div>
                <Countdown to={when} />
              </div>
            )}
            {early && tryIt && (
              <Notice>
                Demo equb: you can draw now. In a real equb, drawing before the set time needs every member to agree first.
              </Notice>
            )}
            {mustAgree && (
              <div className="early-consensus">
                <div className="ec-head">
                  Drawing before the set time needs everyone to agree first. <Am block>ከጊዜ በፊት ለመሳብ ሁሉም መስማማት አለበት</Am>
                </div>
                <div className="ec-bar" aria-hidden="true">
                  <span style={{ width: `${members.length ? (agreed.length / members.length) * 100 : 0}%` }} />
                </div>
                <div className="ec-count">
                  <b className="num">{agreed.length}</b> of {members.length} agreed
                </div>
                {iAgreed ? (
                  <div className="ec-you">
                    ✓ You agreed <Am>ተስማምተዋል</Am>
                  </div>
                ) : (
                  <button className="btn small" type="button" disabled={approve.busy} onClick={() => void approve.run(() => store.approveEarlyDraw(round.id).then(ctx.reload))}>
                    I agree to draw now <Am>አሁን ለመሳብ እስማማለሁ</Am>
                  </button>
                )}
                {approve.error && <Notice kind="error">{approve.error}</Notice>}
              </div>
            )}
            {isOrganizer ? (
              <>
                {unpaid > 0 && <Notice kind="warn">{unpaid} {unpaid === 1 ? 'member has' : 'members have'} not paid this round yet. You can still draw; the winner collects from everyone.</Notice>}
                <button
                  className="btn primary big"
                  type="button"
                  disabled={start.busy || (mustAgree && !allAgreed)}
                  onClick={() => void start.run(() => store.runDraw(round.id))}
                >
                  {start.busy
                    ? 'Drawing…'
                    : mustAgree && !allAgreed
                      ? `Waiting for everyone to agree (${agreed.length}/${members.length})`
                      : 'Start the draw'}{' '}
                  <Am>{mustAgree && !allAgreed ? 'ሁሉም እስኪስማማ' : 'ዕጣውን ጀምር'}</Am>
                </button>
                <a
                  className="btn small ghost"
                  href={telegramShare(
                    drawLink(bundle.equb.id),
                    `${bundle.equb.name}: the round ${round.number} draw is starting. Open the app to watch it live. / የ${round.number}ኛ ዙር ዕጣ ሊጀመር ነው፣ በቀጥታ ይከታተሉ`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                >
                  Call everyone to watch live <Am>ሁሉንም ጥሩ</Am>
                </a>
                {start.error && <Notice kind="error">{start.error}</Notice>}
              </>
            ) : (
              <Notice>
                {firstName(ctx.organizer?.displayName ?? 'The organizer')} starts the draw{mustAgree ? ' once everyone agrees' : ''}. Keep this page open to watch it live with everyone else.
              </Notice>
            )}
          </div>
        )}
        {drawn && revealed && (
          <div className="draw-actions">
            <button
              type="button"
              className="btn small"
              onClick={() => {
                setRevealed(false);
                setPlay(true);
                setReplayKey((k) => k + 1);
              }}
            >
              Replay the draw
            </button>
            <a
              className="btn small"
              href={telegramShare(
                proofLink(round.id),
                `${bundle.equb.name}, round ${round.number}: ${winner?.displayName ?? ''} wins ${birr(pot)} birr. Check the draw yourself: / የ${round.number}ኛ ዙር ዕጣ ውጤት`,
              )}
              target="_blank"
              rel="noreferrer"
            >
              Share on Telegram
            </a>
            <a className="btn small ghost" href={proofLink(round.id)} target="_blank" rel="noreferrer">
              Public proof page
            </a>
            {round.seed && round.winnerMemberId && (
              <a
                className="btn small ghost"
                href={verifyLink({
                  seed: round.seed,
                  equbId: bundle.equb.id,
                  roundNumber: round.number,
                  commitment: round.commitment,
                  prevHash: round.prevHash,
                  winnerId: round.winnerMemberId,
                  eligible: eligible.map((m) => ({ id: m.id, name: m.displayName })),
                })}
                target="_blank"
                rel="noreferrer"
              >
                Verify independently
              </a>
            )}
          </div>
        )}
        {drawn && revealed && <Payout ctx={ctx} round={round} pot={pot} />}
      </section>

      <section className="panel proof">
        <h2>
          Why nobody can rig this draw <Am block>ዕጣው ለምን አይጭበረበርም</Am>
        </h2>
        <div className="fingerprint">
          <div className="muted">Seed fingerprint, posted when the round opened</div>
          <code className="hex" title={round.commitment}>
            {shortHex(round.commitment)}
          </code>
        </div>
        <p>
          When the round opened, a secret seed was sealed and only its fingerprint was posted. The seed decides the winner, so it was fixed
          before anyone could know the result. After the draw the seed is revealed and anyone can check both steps.
        </p>
        <h3>In the draw, in this order</h3>
        <ol className="elig">
          {[...round.eligibleIds].sort().map((id, i) => {
            const m = members.find((x) => x.id === id);
            return (
              <li key={id} className={drawn && revealed ? (id === round.winnerMemberId ? 'pick' : 'out') : ''}>
                <span className="num">{i}</span> {m?.displayName ?? id}
              </li>
            );
          })}
        </ol>
        {drawn && revealed && round.seed && (
          <DrawCheck
            seed={round.seed}
            equbId={round.equbId}
            roundNumber={round.number}
            eligibleIds={round.eligibleIds}
            commitment={round.commitment}
            prevHash={round.prevHash}
            winnerId={round.winnerMemberId!}
            name={(id) => ctx.bundle.members.find((m) => m.id === id)?.displayName ?? id}
          />
        )}
      </section>
    </>
  );
}
