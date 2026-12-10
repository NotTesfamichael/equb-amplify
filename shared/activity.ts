import { potFor, type EqubBundle, type Member } from './model';

// What happened in an equb, newest first, built from the records themselves
// (every step already carries its own time), so nothing can happen quietly.

export type ActivityKind = 'started' | 'joined' | 'opened' | 'logged' | 'confirmed' | 'rejected' | 'drawn' | 'handed';

export interface Activity {
  at: string; // ISO time
  kind: ActivityKind;
  text: string;
  memberId?: string;
  roundId?: string;
}

const birr = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export function activityFor(bundle: EqubBundle): Activity[] {
  const { equb, members, rounds, contributions } = bundle;
  const byId = new Map(members.map((m) => [m.id, m]));
  const name = (id: string | null | undefined) => (id && byId.get(id)?.displayName) || 'A member';
  const organizer = byId.get(equb.organizerId);
  const roundNo = new Map(rounds.map((r) => [r.id, r.number]));
  const out: Activity[] = [];

  if (equb.createdAt) out.push({ at: equb.createdAt, kind: 'started', text: `${organizer?.displayName ?? 'The organizer'} started the equb`, memberId: organizer?.id });
  for (const m of members) {
    if (m.id === equb.organizerId) continue;
    out.push({ at: m.joinedAt, kind: 'joined', text: `${m.displayName} joined`, memberId: m.id });
  }
  for (const r of rounds) {
    if (r.createdAt) out.push({ at: r.createdAt, kind: 'opened', text: `Round ${r.number} opened, its draw sealed`, roundId: r.id });
    if (r.drawnAt && r.winnerMemberId) {
      out.push({ at: r.drawnAt, kind: 'drawn', text: `${name(r.winnerMemberId)} won round ${r.number} (${birr(potFor(equb, members))} birr)`, memberId: r.winnerMemberId, roundId: r.id });
    }
    if (r.payoutConfirmedAt && r.winnerMemberId) {
      const self = r.payoutConfirmedBy === r.winnerMemberId;
      out.push({
        at: r.payoutConfirmedAt,
        kind: 'handed',
        text: self ? `${name(r.winnerMemberId)} confirmed receiving the pot` : `${name(r.payoutConfirmedBy)} marked the pot handed to ${name(r.winnerMemberId)}`,
        memberId: r.winnerMemberId,
        roundId: r.id,
      });
    }
  }
  for (const c of contributions) {
    const n = roundNo.get(c.roundId);
    const round = n ? ` for round ${n}` : '';
    out.push({ at: c.createdAt, kind: 'logged', text: `${name(c.memberId)} logged ${birr(c.amount)} birr${round}`, memberId: c.memberId, roundId: c.roundId });
    if (c.reviewedAt && c.status !== 'pending') {
      const by = organizer?.displayName ?? 'The organizer';
      out.push(
        c.status === 'confirmed'
          ? {
              at: c.reviewedAt,
              kind: 'confirmed',
              text: c.memberId === equb.organizerId ? `${by} confirmed their own payment${round}` : `${by} confirmed ${name(c.memberId)}'s payment${round}`,
              memberId: c.memberId,
              roundId: c.roundId,
            }
          : {
              at: c.reviewedAt,
              kind: 'rejected',
              text: `${by} did not accept ${name(c.memberId)}'s payment${round}${c.note ? `: "${c.note}"` : ''}`,
              memberId: c.memberId,
              roundId: c.roundId,
            },
      );
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** One member's standing: what they've paid, what they'll get, and their odds now. */
export interface Standing {
  paid: number; // birr confirmed so far
  willPay: number; // birr over the whole equb
  pot: number; // what they receive once
  wonRound: number | null;
  received: boolean; // the pot handover is confirmed
  inDraw: number | null; // people in the open round's draw, if they're one of them
}

export function standingFor(bundle: EqubBundle, member: Member): Standing {
  const { equb, members, rounds, contributions } = bundle;
  const won = rounds.find((r) => r.winnerMemberId === member.id);
  const open = rounds.find((r) => r.status === 'open');
  return {
    paid: contributions.filter((c) => c.memberId === member.id && c.status === 'confirmed').reduce((sum, c) => sum + c.amount, 0),
    willPay: equb.amount * members.length,
    pot: potFor(equb, members),
    wonRound: won?.number ?? null,
    received: !!won?.payoutConfirmedAt,
    inDraw: open && open.eligibleIds.includes(member.id) ? open.eligibleIds.length : null,
  };
}
