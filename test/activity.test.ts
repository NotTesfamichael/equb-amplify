import { describe, expect, it } from 'vitest';
import { activityFor, standingFor } from '../shared/activity';
import type { EqubBundle } from '../shared/model';

const bundle: EqubBundle = {
  equb: { id: 'e', name: 'Test', amount: 1000, frequency: 'weekly', startDate: '2026-12-07', drawHour: 18, inviteCode: 'X', organizerId: 'a', status: 'running', createdAt: '2026-12-01T08:00:00Z' },
  members: [
    { id: 'a', equbId: 'e', userId: 'ua', displayName: 'Almaz Tesfaye', position: 0, joinedAt: '2026-12-01T08:00:00Z' },
    { id: 'b', equbId: 'e', userId: 'ub', displayName: 'Dawit Bekele', position: 1, joinedAt: '2026-12-01T09:00:00Z' },
    { id: 'c', equbId: 'e', userId: 'uc', displayName: 'Hiwot Girma', position: 2, joinedAt: '2026-12-01T10:00:00Z' },
  ],
  rounds: [
    { id: 'r1', equbId: 'e', number: 1, dueDate: '2026-12-07', status: 'drawn', commitment: 'h', seed: 's', eligibleIds: ['a', 'b', 'c'], winnerMemberId: 'b', drawnAt: '2026-12-07T15:00:00Z', payoutConfirmedAt: '2026-12-07T17:00:00Z', payoutConfirmedBy: 'a', createdAt: '2026-12-02T08:00:00Z' },
    { id: 'r2', equbId: 'e', number: 2, dueDate: '2026-12-14', status: 'open', commitment: 'h2', eligibleIds: ['a', 'c'], createdAt: '2026-12-08T08:00:00Z' },
  ],
  contributions: [
    { id: 'c1', equbId: 'e', roundId: 'r1', memberId: 'b', amount: 1000, method: 'telebirr', paidOn: '2026-12-05', status: 'confirmed', createdAt: '2026-12-05T10:00:00Z', reviewedAt: '2026-12-05T11:00:00Z' },
    { id: 'c2', equbId: 'e', roundId: 'r1', memberId: 'c', amount: 1000, method: 'cbe', paidOn: '2026-12-05', status: 'rejected', note: 'wrong amount', createdAt: '2026-12-05T12:00:00Z', reviewedAt: '2026-12-05T13:00:00Z' },
  ],
};

describe('activity', () => {
  it('lists every step, newest first, with who did it', () => {
    const a = activityFor(bundle);
    expect(a.map((x) => x.text)).toEqual([
      'Round 2 opened, its draw sealed',
      'Almaz Tesfaye marked the pot handed to Dawit Bekele',
      'Dawit Bekele won round 1 (3,000 birr)',
      `Almaz Tesfaye did not accept Hiwot Girma's payment for round 1: "wrong amount"`,
      'Hiwot Girma logged 1,000 birr for round 1',
      "Almaz Tesfaye confirmed Dawit Bekele's payment for round 1",
      'Dawit Bekele logged 1,000 birr for round 1',
      'Round 1 opened, its draw sealed',
      'Hiwot Girma joined',
      'Dawit Bekele joined',
      'Almaz Tesfaye started the equb',
    ]);
  });
});

describe('standing', () => {
  it('a winner has received the pot and is out of the draw', () => {
    expect(standingFor(bundle, bundle.members[1]!)).toEqual({ paid: 1000, willPay: 3000, pot: 3000, wonRound: 1, received: true, inDraw: null });
  });
  it('someone still in the draw sees their odds', () => {
    expect(standingFor(bundle, bundle.members[2]!)).toMatchObject({ paid: 0, wonRound: null, inDraw: 2 });
  });
});

describe('activity wording', () => {
  it("says 'their own' when the organizer confirms their own payment", () => {
    const b = { ...bundle, contributions: [{ ...bundle.contributions[0]!, memberId: 'a' }] };
    expect(activityFor(b).map((x) => x.text)).toContain('Almaz Tesfaye confirmed their own payment for round 1');
  });
});
