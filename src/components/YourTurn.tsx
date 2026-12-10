import { standingFor } from '../../shared/activity';
import { ethiopianClock } from '../../shared/ethiopian';
import type { EqubCtx } from '../pages/EqubView';
import { birr, ethDate, ethDateAm, gregDate, hourLabel } from '../lib/format';
import { Am } from './ui';
import { CardIcon } from './CardIcon';

/** The signed-in member's own standing: odds, money in and out, next draw. */
export function YourTurn({ ctx }: { ctx: EqubCtx }) {
  const { bundle, self, round } = ctx;
  const { equb } = bundle;
  const s = standingFor(bundle, self);
  const open = round?.status === 'open' ? round : undefined;
  const left = Math.max(0, s.willPay - s.paid);

  let headline: string;
  let am: string;
  if (s.wonRound) {
    headline = s.received ? `You won round ${s.wonRound} and received the pot` : `You won round ${s.wonRound}`;
    am = `የ${s.wonRound}ኛ ዙር ዕቁብ ደርሶዎታል`;
  } else if (s.inDraw) {
    headline = s.inDraw === 1 ? 'You are the last one in the draw: this pot is yours' : `Your chance this round: 1 in ${s.inDraw}`;
    am = `ዕድልዎ፦ ከ${s.inDraw} አንድ`;
  } else if (equb.status === 'forming') {
    headline = 'Nobody knows the order in advance';
    am = 'ተራው አስቀድሞ አይታወቅም';
  } else {
    headline = 'You are in the next draw';
    am = 'በቀጣዩ ዕጣ ውስጥ ነዎት';
  }

  return (
    <section className="panel your-turn" aria-labelledby="turn-h">
      <div className="card-head">
        <CardIcon name="chance" tone="violet" />
        <h2 id="turn-h">
          {headline} <Am block>{am}</Am>
        </h2>
      </div>
      {!s.wonRound && equb.status !== 'forming' && (
        <p>Each round is drawn only from members who haven't won yet, so your chance grows every round until you win.</p>
      )}
      {equb.status === 'forming' && <p>Each round is drawn from members who haven't won yet. Your chance grows every round until you win.</p>}
      <dl className="turn-facts">
        <div>
          <dt>Paid so far</dt>
          <dd className="num">
            {birr(s.paid)} <small>of {birr(s.willPay)} birr</small>
          </dd>
        </div>
        <div>
          <dt>{s.wonRound ? 'You received' : 'You will receive'}</dt>
          <dd className="num">
            {birr(s.pot)} <small>birr, once</small>
          </dd>
        </div>
        {s.wonRound && left > 0 && (
          <div>
            <dt>Still to pay</dt>
            <dd className="num">
              {birr(left)} <small>birr, so everyone gets their turn</small>
            </dd>
          </div>
        )}
        {open && (
          <div>
            <dt>Next draw</dt>
            <dd>
              {ethDate(open.dueDate)} <Am>{ethDateAm(open.dueDate)}</Am>
              <small className="muted">
                {' '}
                {gregDate(open.dueDate)}, {hourLabel(equb.drawHour)} ({ethiopianClock(equb.drawHour)})
              </small>
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
