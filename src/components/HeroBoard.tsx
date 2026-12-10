import { useEffect, useMemo, useState } from 'react';
import type { Member } from '../../shared/model';
import { birr } from '../lib/format';
import { useReducedMotion } from '../lib/hooks';
import { SplitFlap } from '../themes/board';
import { Am } from './ui';

// A sample equb that keeps running on the welcome page: payments come in one
// by one, the board shuffles, a winner lands, then the next round starts.
const PEOPLE = ['Hiwot Girma', 'Dawit Bekele', 'Selam Worku', 'Yonas Alemu', 'Meseret Haile', 'Biniam Tadesse', 'Rahel Desta', 'Kebede Abebe', 'Tigist Mulugeta', 'Henok Assefa'];
const AMOUNT = 2000;
const MEMBERS: Member[] = PEOPLE.map((displayName, i) => ({
  id: `hero-${i}`,
  equbId: 'hero',
  userId: `hero-${i}`,
  displayName,
  position: i,
  joinedAt: '2026-01-01T00:00:00.000Z',
}));
const POT = AMOUNT * MEMBERS.length;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Phase = 'collecting' | 'drawing' | 'won';

export function HeroBoard() {
  const reduce = useReducedMotion();
  const [round, setRound] = useState(4);
  const [winners, setWinners] = useState<string[]>(['hero-3', 'hero-7', 'hero-1']);
  const [paid, setPaid] = useState(0);
  const [phase, setPhase] = useState<Phase>('collecting');
  const [winnerId, setWinnerId] = useState<string | null>(null);

  const eligibleKey = winners.join('|');
  const eligibleIds = useMemo(() => MEMBERS.filter((m) => !winners.includes(m.id)).map((m) => m.id), [eligibleKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Collect payments, then draw.
  useEffect(() => {
    if (phase !== 'collecting') return;
    let stop = false;
    void (async () => {
      if (reduce) {
        setPaid(MEMBERS.length);
        return;
      }
      for (let i = 1; i <= MEMBERS.length && !stop; i++) {
        await sleep(i === 1 ? 900 : 260 + Math.random() * 260);
        if (!stop) setPaid(i);
      }
      await sleep(700);
      if (stop) return;
      setWinnerId(eligibleIds[Math.floor(Math.random() * eligibleIds.length)]!);
      setPhase('drawing');
    })();
    return () => {
      stop = true;
    };
  }, [phase, eligibleIds, reduce]);

  // Show the winner for a moment, then open the next round.
  useEffect(() => {
    if (phase !== 'won') return;
    const t = setTimeout(() => {
      const next = eligibleIds.length <= 2 ? [] : [...winners, winnerId!];
      setWinners(next);
      setRound((r) => (next.length === 0 ? 1 : r + 1));
      setWinnerId(null);
      setPaid(0);
      setPhase('collecting');
    }, 4200);
    return () => clearTimeout(t);
  }, [phase, eligibleIds, winners, winnerId]);

  const winner = MEMBERS.find((m) => m.id === winnerId);

  return (
    <figure className="hero-board" aria-label="A sample equb draw, running on a loop">
      <div className="hb-head">
        <span className="hb-live">
          <i /> Live
        </span>
        <span>
          Idir Savings · round <b className="num">{round}</b> of {MEMBERS.length}
        </span>
      </div>

      <SplitFlap
        members={MEMBERS}
        eligibleIds={eligibleIds}
        winnerId={phase === 'collecting' ? null : winnerId}
        play={phase === 'drawing' && !reduce}
        pot={POT}
        roundNumber={round}
        onDone={() => setPhase('won')}
      />

      <div className="hb-foot">
        <div className="hb-pot">
          <span className="num">{birr(phase === 'collecting' ? paid * AMOUNT : POT)}</span>
          <small>
            birr {phase === 'won' && winner ? `to ${winner.displayName.split(' ')[0]}` : phase === 'drawing' ? 'pot, drawing now' : 'collected'}
          </small>
        </div>
        <ol className="hb-dots" aria-label={`${paid} of ${MEMBERS.length} paid`}>
          {MEMBERS.map((m, i) => (
            <li key={m.id} className={[i < paid ? 'paid' : '', winners.includes(m.id) ? 'won' : '', m.id === winnerId && phase === 'won' ? 'now' : ''].join(' ')} title={m.displayName} />
          ))}
        </ol>
      </div>
      <figcaption className="hb-caption">
        {phase === 'won' && winner ? (
          <>
            {winner.displayName} wins. Every member's browser checks the draw. <Am>ዕጣው በሁሉም አባላት ይረጋገጣል</Am>
          </>
        ) : phase === 'drawing' ? (
          <>Drawing from {eligibleIds.length} members who haven't won yet.</>
        ) : (
          <>
            Payments coming in: {paid} of {MEMBERS.length}. <Am>ክፍያዎች እየገቡ ነው</Am>
          </>
        )}
      </figcaption>
    </figure>
  );
}
