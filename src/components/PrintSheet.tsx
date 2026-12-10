import { cellState, contributionFor, finesFor, potFor } from '../../shared/model';
import type { EqubCtx } from '../pages/EqubView';
import { birr, ethDate, FREQ, gregDate, todayIso } from '../lib/format';

/** The ledger as a sheet of paper: only shown when printing (or saving as PDF). */
export function PrintSheet({ ctx }: { ctx: EqubCtx }) {
  const { bundle, today } = ctx;
  const { equb } = bundle;
  const members = [...bundle.members].sort((a, b) => a.position - b.position);
  const rounds = [...bundle.rounds].sort((a, b) => a.number - b.number);
  const organizer = members.find((m) => m.id === equb.organizerId);
  const printed = todayIso();
  const fines = finesFor(bundle, today);
  const fineOf = (id: string) => fines.filter((f) => f.memberId === id).reduce((s, f) => s + f.amount, 0);
  const short = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  return (
    <div className="print-sheet" aria-hidden="true">
      <header>
        <h1>{equb.name}</h1>
        <p>
          {birr(equb.amount)} birr {FREQ[equb.frequency].en} from each of {members.length} members, pot {birr(potFor(equb, members))} birr.
          {equb.lateFine ? ` Late fine ${birr(equb.lateFine)} birr per round.` : ''} Organizer: {organizer?.displayName ?? ''}. Printed {ethDate(printed)} ({gregDate(printed)}).
        </p>
      </header>
      <table>
        <thead>
          <tr>
            <th>Member</th>
            {rounds.map((r) => (
              <th key={r.id}>
                Round {r.number}
                <small>due {short(r.dueDate)}</small>
              </th>
            ))}
            {!!equb.lateFine && <th>Fines owed</th>}
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.id}>
              <th>{m.displayName}</th>
              {rounds.map((r) => {
                const c = contributionFor(bundle.contributions, r.id, m.id);
                const st = cellState(r, c, today);
                const text =
                  st === 'paid' ? `${birr(c!.amount)}, ${short(c!.paidOn)}${c!.paidOn > r.dueDate ? ' (late)' : ''}` : st === 'pending' ? 'waiting for check' : st === 'late' ? 'LATE' : st === 'rejected' ? 'not accepted' : '';
                return (
                  <td key={r.id} className={`ps-${st}`}>
                    {text}
                    {r.winnerMemberId === m.id && <b> WON</b>}
                  </td>
                );
              })}
              {!!equb.lateFine && <td>{fineOf(m.id) ? birr(fineOf(m.id)) : ''}</td>}
            </tr>
          ))}
          <tr className="winners-row">
            <th>Winner</th>
            {rounds.map((r) => (
              <td key={r.id}>{r.winnerMemberId ? members.find((m) => m.id === r.winnerMemberId)?.displayName : 'not drawn yet'}</td>
            ))}
            {!!equb.lateFine && <td>total {birr(fines.reduce((s, f) => s + f.amount, 0))}</td>}
          </tr>
        </tbody>
      </table>
      <p className="print-note">
        Each draw can be checked by anyone at {location.origin}/#/proof/&lt;round&gt;. Amounts in birr; "paid" means confirmed by the organizer.
      </p>
      <div className="signatures">
        <span>Organizer signature</span>
        <span>Witness signature</span>
        <span>Date</span>
      </div>
    </div>
  );
}
