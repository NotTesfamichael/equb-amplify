import { useState, type ReactNode } from 'react';
import { daysBetween, potFor, wonRound, type Contribution, type MemberRoundState } from '../../shared/model';
import { ethiopianClock } from '../../shared/ethiopian';
import { Activity } from '../components/Activity';
import { HomeBoard } from './BoardTab';
import { Countdown } from '../components/Countdown';
import { Payout } from '../components/Payout';
import { ReviewPayment } from '../components/ReviewPayment';
import { YourTurn } from '../components/YourTurn';
import { telegramText } from '../lib/share';
import { Am, Avatar, Notice } from '../components/ui';
import { birr, drawTime, ethDate, ethDateAm, firstName, FREQ, gregDate, hourLabel } from '../lib/format';
import { useAction } from '../lib/hooks';
import { threadFor } from '../lib/threads';
import { store } from '../store';
import { RoundProgress } from '../themes';
import type { EqubCtx } from './EqubView';

/** A tracked mono-caps eyebrow label above a card heading. */
function Kick({ tone, children }: { tone?: 'lime' | 'orange' | 'violet'; children: ReactNode }) {
  return (
    <span className={`kick${tone ? ` ${tone}` : ''}`}>
      <i aria-hidden="true" />
      {children}
    </span>
  );
}

/** The dark pot hero: now the top of the left column so the board runs full height beside it. */
function Hero({ ctx, pot, roundOpen, totalRounds }: { ctx: EqubCtx; pot: number; roundOpen: boolean; totalRounds: number }) {
  const { bundle, round, isOrganizer } = ctx;
  const { equb, members } = bundle;
  return (
    <section className="hero-card">
      <div className="hero-top">
        <div className="hero-head">
          {round && (
            <Kick>
              Round {round.number} {roundOpen ? 'open' : 'drawn'} <Am>ዙር {round.number}</Am>
            </Kick>
          )}
          <h1>{equb.name}</h1>
        </div>
        <div className="chips">
          <span className="chip">{members.length} members</span>
          <span className="chip">
            {birr(equb.amount)} birr {FREQ[equb.frequency].en}
          </span>
          {!!equb.lateFine && <span className="chip">Late fine {birr(equb.lateFine)}</span>}
          {isOrganizer && <span className="chip strong">You organize</span>}
        </div>
      </div>
      <div className="pot">
        <div>
          <div className="pot-num num">
            {birr(pot)}
            <small> birr</small>
          </div>
          <div className="pot-label">
            {roundOpen ? "This round's pot" : 'Pot each round'} <Am>የዙሩ ዕቁብ</Am>
          </div>
        </div>
        {round && (
          <div className="round-badge">
            <span className="num">{round.number}</span>
            <small>/{totalRounds}</small>
            <span className="round-badge-label">round</span>
          </div>
        )}
      </div>
      <RoundStrip ctx={ctx} />
    </section>
  );
}

function PayToPanel({ ctx }: { ctx: EqubCtx }) {
  const { bundle, isOrganizer, organizer } = ctx;
  const { equb } = bundle;
  const payTo = equb.payTo?.trim();
  const save = useAction();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(payTo ?? '');

  // Members only see the panel once the organizer has set an account.
  if (!isOrganizer && !payTo) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void save.run(async () => {
      await store.setPayTo(equb.id, value);
      await ctx.reload();
      setEditing(false);
    });
  };

  return (
    <section className="panel payto-panel">
      <Kick tone="lime">Send payment to</Kick>
      <h2 className="panel-title">
        Where to pay <Am>የክፍያ መድረሻ</Am>
      </h2>
      {editing ? (
        <form className="payto-edit" onSubmit={submit}>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={200}
            placeholder="e.g. telebirr 0912 345 678, or CBE 1000123456789"
            aria-label="Payment account"
            autoFocus
          />
          <div className="actions-row">
            <button className="btn primary small" type="submit" disabled={save.busy}>
              {save.busy ? 'Saving…' : 'Save'}
            </button>
            <button className="btn small" type="button" onClick={() => { setEditing(false); setValue(payTo ?? ''); }}>
              Cancel
            </button>
          </div>
          {save.error && <Notice kind="error">{save.error}</Notice>}
        </form>
      ) : payTo ? (
        <>
          <p className="payto-value">
            <b>{payTo}</b>
          </p>
          <p className="muted">{isOrganizer ? 'Members see this so they know where to send their contribution.' : `Send your contribution here, then log it on the Pay tab.`}</p>
          {isOrganizer && (
            <button className="btn small" type="button" onClick={() => setEditing(true)}>
              Edit account
            </button>
          )}
        </>
      ) : (
        <>
          <p className="muted">Members don't know where to send their contribution yet. Add your {organizer ? '' : ''}account so they can pay.</p>
          <button className="btn primary small" type="button" onClick={() => setEditing(true)}>
            Add your account
          </button>
        </>
      )}
    </section>
  );
}

export function HomeTab({ ctx }: { ctx: EqubCtx }) {
  const { bundle, round, states, summary, isOrganizer, self } = ctx;
  const { equb, members } = bundle;
  const [reviewing, setReviewing] = useState<Contribution | null>(null);
  const open = useAction();
  const pot = potFor(equb, members);
  const mine = states.find((s) => s.member.id === self.id);
  const unpaid = states.filter((s) => s.state !== 'paid');
  const pendingAll = bundle.contributions.filter((c) => c.status === 'pending');
  const totalRounds = members.length;
  const roundOpen = round?.status === 'open';
  const pct = summary && pot ? Math.round((summary.collected / pot) * 100) : 0;

  const gathering = equb.status === 'forming' && (
    <section className="panel">
      <h2>
        Gathering members <Am block>አባላት እየተሰበሰቡ ነው</Am>
      </h2>
      <p>
        {members.length} {members.length === 1 ? 'person has' : 'people have'} joined. Share the invite code <b className="code">{equb.inviteCode}</b>.
        {isOrganizer ? ' When everyone is in, open round 1: the member list is then fixed.' : ' The organizer opens round 1 when everyone is in.'}
      </p>
      <div className="actions-row">
        <a className="btn" href={`#/e/${equb.id}/members`}>
          Invite people
        </a>
        {isOrganizer && (
          <button className="btn primary" type="button" disabled={open.busy} onClick={() => void open.run(() => store.openRound(equb.id))}>
            Open round 1
          </button>
        )}
      </div>
      {open.error && <Notice kind="error">{open.error}</Notice>}
    </section>
  );

  return (
    <div className="page home">
      {round ? (
        <div className="home-split">
          <div className="home-col">
            <Hero ctx={ctx} pot={pot} roundOpen={roundOpen} totalRounds={totalRounds} />

            {roundOpen && round && mine && (mine.state === 'late' || mine.state === 'rejected') && (
              <Notice kind="warn">
                {mine.state === 'rejected' ? (
                  <>
                    Your payment for round {round.number} was not accepted. Please log it again. <a href={`#/e/${equb.id}/pay`}>Open Pay</a>. <Am>ክፍያዎ አልተቀበለም</Am>
                  </>
                ) : (
                  <>
                    Your {birr(equb.amount)} birr for round {round.number} is {daysBetween(round.dueDate, ctx.today)}{' '}
                    {daysBetween(round.dueDate, ctx.today) === 1 ? 'day' : 'days'} overdue{equb.lateFine ? `, plus a ${birr(equb.lateFine)} birr late fine` : ''}.{' '}
                    <a href={`#/e/${equb.id}/pay`}>Log your payment</a>. <Am>የ{birr(equb.amount)} ብር መዋጮዎ አልፏል</Am>
                  </>
                )}
              </Notice>
            )}

            {summary && (
              <>
                <section className="panel progress-panel">
                  <div className="progress-head">
                    <div className="panel-lead">
                      <Kick tone="lime">Payments · round {round.number}</Kick>
                      <h2 className="panel-title">
                        {roundOpen ? 'This round' : `Round ${round.number}`} <Am>በዚህ ዙር</Am>
                      </h2>
                    </div>
                    <div className="count num">
                      {summary.paid}
                      <em>/{summary.total} paid</em>
                    </div>
                  </div>
                  <RoundProgress ctx={ctx} />
                  <div className="meter-foot">
                    <span className="legend-line muted">
                      {birr(summary.collected)} of {birr(pot)} birr confirmed
                      {summary.pending > 0 && `, ${summary.pending} waiting`}
                      {summary.late > 0 && `, ${summary.late} late`}
                    </span>
                    <span className="pct">{pct}%</span>
                  </div>

                  {mine && mine.state !== 'paid' && mine.state !== 'pending' && (
                    <a className="btn primary wide" href={`#/e/${equb.id}/pay`}>
                      Log my payment <Am>ክፍያዬን መዝግብ</Am>
                    </a>
                  )}
                  {mine?.state === 'pending' && <Notice>Your payment is waiting for {isOrganizer ? 'you' : firstName(ctx.organizer?.displayName ?? 'the organizer')} to check it.</Notice>}
                </section>

                <PayToPanel ctx={ctx} />

                <section className="panel due-panel">
                  <Kick tone="violet">{roundOpen ? 'Next draw' : 'This round'}</Kick>
                  <div className="due">
                    <div className="cal" aria-hidden="true">
                      <b>{ethDate(round.dueDate).split(' ')[1]?.replace(',', '')}</b>
                      <small>{ethDateAm(round.dueDate).split(' ')[0]}</small>
                    </div>
                    <div>
                      <div className="due-title">
                        {roundOpen ? 'Due' : 'Was due'} {ethDate(round.dueDate)} <Am>{ethDateAm(round.dueDate)}</Am>
                      </div>
                      <div className="muted">{gregDate(round.dueDate, true)} (Gregorian)</div>
                    </div>
                  </div>
                  {roundOpen ? (
                    <div className="draw-when">
                      <div className="draw-when-label">
                        Draw at {hourLabel(equb.drawHour)} <Am>{ethiopianClock(equb.drawHour)}</Am>
                      </div>
                      <Countdown to={drawTime(round.dueDate, equb.drawHour)} />
                      <a className="btn primary" href={`#/e/${equb.id}/draw`}>
                        {isOrganizer ? 'Go to the draw' : 'Watch the draw'}
                      </a>
                    </div>
                  ) : (
                    <WinnerLine ctx={ctx} />
                  )}
                </section>

                <section className="panel owe-panel">
                  <Kick tone="orange">{unpaid.length ? 'Still to pay' : 'All settled'}</Kick>
                  <h2 className="panel-title">
                    {unpaid.length ? 'Still to pay' : 'Everyone has paid'} <Am>{unpaid.length ? 'ገና ያልከፈሉ' : 'ሁሉም ከፍለዋል'}</Am>
                  </h2>
                  {isOrganizer && roundOpen && unpaid.some((s) => s.state !== 'pending') && (
                    <a className="btn small" href={telegramText(groupReminder(ctx))} target="_blank" rel="noreferrer">
                      Remind the group on Telegram
                    </a>
                  )}
                  {unpaid.length > 0 && (
                    <ul className="owe">
                      {unpaid.map((s) => (
                        <OweRow key={s.member.id} s={s} ctx={ctx} onCheck={setReviewing} />
                      ))}
                    </ul>
                  )}
                  {isOrganizer && pendingAll.filter((c) => c.roundId !== round.id).length > 0 && (
                    <Notice kind="warn">There are payments from earlier rounds waiting for your check. Open the Ledger to see them.</Notice>
                  )}
                </section>
              </>
            )}

            {isOrganizer && !roundOpen && equb.status === 'running' && (
              <section className="panel">
                <Kick tone="lime">Next round</Kick>
                <h2 className="panel-title">
                  Open round {round.number + 1} <Am>ቀጣዩ ዙር</Am>
                </h2>
                <p>Round {round.number + 1} opens with a new sealed seed. Members who already won stay out of the draw but keep paying.</p>
                <button className="btn primary" type="button" disabled={open.busy} onClick={() => void open.run(() => store.openRound(equb.id))}>
                  Open round {round.number + 1}
                </button>
                {open.error && <Notice kind="error">{open.error}</Notice>}
              </section>
            )}

            {equb.status === 'finished' && <Notice kind="ok">Every member has received the pot. This equb is complete.</Notice>}

            <YourTurn ctx={ctx} />
            <Activity bundle={bundle} />
          </div>

          <div className="board-col">
            <HomeBoard ctx={ctx} />
          </div>
        </div>
      ) : (
        <div className="home-more">
          <Hero ctx={ctx} pot={pot} roundOpen={roundOpen} totalRounds={totalRounds} />
          {gathering}
          <Activity bundle={bundle} />
        </div>
      )}

      {reviewing && <ReviewPayment ctx={ctx} contribution={reviewing} onClose={() => setReviewing(null)} />}
    </div>
  );
}

function RoundStrip({ ctx }: { ctx: EqubCtx }) {
  const { bundle, round } = ctx;
  const total = bundle.members.length;
  return (
    <ol className="round-strip" aria-label={round ? `Round ${round.number} of ${total}` : `${total} rounds`}>
      {Array.from({ length: total }, (_, i) => {
        const r = bundle.rounds.find((x) => x.number === i + 1);
        const winner = r?.winnerMemberId ? bundle.members.find((m) => m.id === r.winnerMemberId) : undefined;
        const cls = r?.status === 'drawn' ? 'done' : r?.status === 'open' ? 'now' : '';
        return (
          <li key={i} className={cls} title={winner ? `Round ${i + 1}: ${winner.displayName}` : `Round ${i + 1}`}>
            <span className="rs-n">{i + 1}</span>
            {winner && <span className="rs-w">{firstName(winner.displayName)}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function WinnerLine({ ctx }: { ctx: EqubCtx }) {
  const { round, bundle } = ctx;
  const w = bundle.members.find((m) => m.id === round?.winnerMemberId);
  if (!round || !w) return null;
  return (
    <div className="winner-line">
      <div className="muted">Round {round.number} went to</div>
      <div className="winner-name">{w.displayName}</div>
      <a className="btn small" href={`#/e/${bundle.equb.id}/draw`}>
        See the proof
      </a>
      <Payout ctx={ctx} round={round} pot={potFor(bundle.equb, bundle.members)} />
    </div>
  );
}

function OweRow({ s, ctx, onCheck }: { s: MemberRoundState; ctx: EqubCtx; onCheck: (c: Contribution) => void }) {
  const { isOrganizer, round, bundle } = ctx;
  const late = round ? daysBetween(round.dueDate, ctx.today) : 0;
  const status =
    s.state === 'pending'
      ? 'Receipt waiting for a check'
      : s.state === 'late'
        ? `${late} ${late === 1 ? 'day' : 'days'} late${bundle.equb.lateFine ? `, fine ${birr(bundle.equb.lateFine)} birr` : ''}`
        : s.state === 'rejected'
          ? 'Payment not accepted, pay again'
          : round
            ? daysLeft(Math.max(0, daysBetween(ctx.today, round.dueDate)))
            : '';
  const reminder = `Equb reminder: your ${birr(bundle.equb.amount)} birr for ${bundle.equb.name}, round ${round?.number}, was due ${round ? ethDate(round.dueDate) : ''}. / የዕቁብ ማስታወሻ፦ የ${birr(bundle.equb.amount)} ብር መዋጮዎ ደርሷል።`;
  const won = wonRound(bundle, s.member.id);
  return (
    <li className={`owe-row ${s.state}`}>
      <Avatar name={s.member.displayName} color={threadFor(s.member.position).color} />
      <span className="who">
        {s.member.displayName}
        {won && <small className="muted"> won round {won}</small>}
        <span className={`st ${s.state}`}>{status}</span>
      </span>
      {isOrganizer && s.state === 'pending' && s.contribution && (
        <button className="btn small primary" type="button" onClick={() => onCheck(s.contribution!)}>
          Check
        </button>
      )}
      {isOrganizer && (s.state === 'late' || s.state === 'due' || s.state === 'rejected') && s.member.id !== ctx.self.id && (
        <a className="btn small" href={s.member.phone ? `sms:${s.member.phone.replace(/\s/g, '')}?&body=${encodeURIComponent(reminder)}` : undefined} onClick={(e) => {
          if (!s.member.phone) {
            e.preventDefault();
            void navigator.clipboard?.writeText(reminder);
            (e.currentTarget as HTMLAnchorElement).textContent = 'Copied';
          }
        }}>
          Remind
        </a>
      )}
    </li>
  );
}

/** One message for the equb's Telegram group, naming who still has to pay. */
function groupReminder(ctx: EqubCtx): string {
  const { bundle, round, states } = ctx;
  if (!round) return '';
  const owing = states.filter((s) => s.state === 'due' || s.state === 'late' || s.state === 'rejected').map((s) => `- ${s.member.displayName}`);
  return [
    `${bundle.equb.name}, round ${round.number}: ${birr(bundle.equb.amount)} birr each, due ${ethDate(round.dueDate)} (${gregDate(round.dueDate)}).`,
    `Still to pay / ገና ያልከፈሉ፦`,
    ...owing,
    `Log your payment in Equb once you've paid. / ከከፈሉ በኋላ በዕቁብ ይመዝግቡ።`,
  ].join('\n');
}

const daysLeft = (n: number) => (n === 0 ? 'Due today' : n === 1 ? '1 day left' : `${n} days left`);
