import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pickWinner, randomSeed, sha256Hex, verifyDraw } from '../shared/draw';
import { ethiopianClock, formatEthiopian, fromEthiopian, toEthiopian } from '../shared/ethiopian';
import { cellState, dueDateFor, finesFor, isTrialEmail, validateEqubInput, publicName, shouldRemind, trialExpired, summarize, validateContributionInput, type Contribution, type Round } from '../shared/model';
import { parseBirr, parseReceiptDate, readFromExpense } from '../shared/receiptText';

describe('ethiopian calendar', () => {
  it('converts known dates', () => {
    expect(toEthiopian('2026-09-11')).toEqual({ year: 2019, month: 1, day: 1 }); // Enkutatash 2019
    expect(toEthiopian('2027-02-07')).toEqual({ year: 2019, month: 5, day: 30 }); // Tir 30, 2019
    expect(toEthiopian('2027-09-12')).toEqual({ year: 2020, month: 1, day: 1 }); // after Pagume 6
    expect(toEthiopian('2027-09-11')).toEqual({ year: 2019, month: 13, day: 6 });
    expect(toEthiopian('2025-01-07')).toEqual({ year: 2017, month: 4, day: 29 }); // Genna
  });
  it('round-trips every day for a few years', () => {
    let iso = '2024-01-01';
    for (let i = 0; i < 1500; i++) {
      expect(fromEthiopian(toEthiopian(iso))).toBe(iso);
      const d = new Date(iso + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + 1);
      iso = d.toISOString().slice(0, 10);
    }
  });
  it('formats', () => {
    expect(formatEthiopian('2027-02-07')).toBe('Tir 30, 2019');
    expect(formatEthiopian('2027-02-07', 'am')).toBe('ጥር 30 ፣ 2019');
    expect(ethiopianClock(18)).toBe('ማታ 12 ሰዓት');
    expect(ethiopianClock(7)).toBe('ጠዋት 1 ሰዓት');
  });
});

describe('fair draw', () => {
  const ids = ['m-c', 'm-a', 'm-b', 'm-d'];
  it('is deterministic and ignores the order of eligible ids', async () => {
    const seed = 'a'.repeat(64);
    const one = await pickWinner({ seed, equbId: 'e1', roundNumber: 3, eligibleIds: ids });
    const two = await pickWinner({ seed, equbId: 'e1', roundNumber: 3, eligibleIds: [...ids].reverse() });
    expect(one.winnerId).toBe(two.winnerId);
    expect(one.sortedIds).toEqual(['m-a', 'm-b', 'm-c', 'm-d']);
    expect(one.winnerId).toBe(one.sortedIds[one.index]);
  });
  it('verifies a commitment and catches a wrong seed or winner', async () => {
    const seed = randomSeed();
    const commitment = await sha256Hex(seed);
    const r = await pickWinner({ seed, equbId: 'e1', roundNumber: 1, eligibleIds: ids });
    const ok = await verifyDraw({ seed, equbId: 'e1', roundNumber: 1, eligibleIds: ids, commitment, claimedWinnerId: r.winnerId });
    expect(ok.commitmentOk && ok.winnerOk).toBe(true);
    const badSeed = await verifyDraw({ seed: randomSeed(), equbId: 'e1', roundNumber: 1, eligibleIds: ids, commitment, claimedWinnerId: r.winnerId });
    expect(badSeed.commitmentOk).toBe(false);
    const other = ids.find((x) => x !== r.winnerId)!;
    const badWinner = await verifyDraw({ seed, equbId: 'e1', roundNumber: 1, eligibleIds: ids, commitment, claimedWinnerId: other });
    expect(badWinner.winnerOk).toBe(false);
  });
  it('spreads wins roughly evenly', async () => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 2000; i++) {
      const r = await pickWinner({ seed: randomSeed(), equbId: 'e', roundNumber: 1, eligibleIds: ids });
      counts[r.winnerId] = (counts[r.winnerId] ?? 0) + 1;
    }
    for (const id of ids) expect(counts[id]).toBeGreaterThan(400);
  });
  it('refuses an empty draw', async () => {
    await expect(pickWinner({ seed: 'x', equbId: 'e', roundNumber: 1, eligibleIds: [] })).rejects.toThrow();
  });
});

describe('ledger rules', () => {
  const round: Round = { id: 'r1', equbId: 'e', number: 1, dueDate: '2027-02-07', status: 'open', commitment: 'x', eligibleIds: [] };
  const c = (status: Contribution['status']): Contribution => ({
    id: 'c', equbId: 'e', roundId: 'r1', memberId: 'm', amount: 2000, method: 'telebirr', paidOn: '2027-02-01', status, createdAt: '2027-02-01T00:00:00Z',
  });
  it('derives cell states', () => {
    expect(cellState(round, c('confirmed'), '2027-03-01')).toBe('paid');
    expect(cellState(round, c('pending'), '2027-03-01')).toBe('pending');
    expect(cellState(round, undefined, '2027-02-07')).toBe('due');
    expect(cellState(round, undefined, '2027-02-08')).toBe('late');
    expect(cellState(round, c('rejected'), '2027-02-01')).toBe('rejected');
    expect(cellState(undefined, undefined, '2027-02-08')).toBe('future');
  });
  it('schedules rounds', () => {
    expect(dueDateFor({ startDate: '2027-01-31', frequency: 'monthly' }, 2)).toBe('2027-02-28');
    expect(dueDateFor({ startDate: '2027-01-31', frequency: 'weekly' }, 3)).toBe('2027-02-14');
    expect(dueDateFor({ startDate: '2027-01-31', frequency: 'biweekly' }, 2)).toBe('2027-02-14');
  });
  it('summarizes', () => {
    const s = summarize([
      { member: {} as never, state: 'paid', contribution: c('confirmed'), won: false },
      { member: {} as never, state: 'pending', won: false },
      { member: {} as never, state: 'late', won: false },
    ]);
    expect(s).toMatchObject({ paid: 1, pending: 1, late: 1, total: 3, collected: 2000 });
  });
  it('validates contributions', () => {
    expect(validateContributionInput({ amount: 2000, method: 'telebirr', paidOn: '2027-02-01', reference: 'CHK7Q2LX91' })).toBeNull();
    expect(validateContributionInput({ amount: 2000, method: 'telebirr', paidOn: '2027-02-01', reference: '' })).toMatch(/reference/);
    expect(validateContributionInput({ amount: 2000, method: 'cash', paidOn: '2027-02-01' })).toBeNull();
  });
  it('shortens names for public pages', () => {
    expect(publicName('Hiwot Girma')).toBe('Hiwot G.');
    expect(publicName('Almaz Tesfaye Bekele')).toBe('Almaz B.');
    expect(publicName('Selam')).toBe('Selam');
  });
  it('picks reminder days', () => {
    expect([3, 2, 1, 0, -1, -2, -3, -4].map(shouldRemind)).toEqual([false, true, false, true, true, false, false, true]);
  });
});

describe('try-it accounts', () => {
  it('recognises only the trial domain', () => {
    expect(isTrialEmail('try-abc@demo.equb.app')).toBe(true);
    expect(isTrialEmail('try-abc@gmail.com')).toBe(false);
    expect(isTrialEmail(undefined)).toBe(false);
  });
  it('expires after a day', () => {
    const now = new Date('2026-12-05T12:00:00Z');
    expect(trialExpired(new Date('2026-12-04T13:00:00Z'), now)).toBe(false);
    expect(trialExpired(new Date('2026-12-04T11:00:00Z'), now)).toBe(true);
  });
});

describe('reading a receipt from Textract output', () => {
  it('reads a Telebirr transfer', () => {
    const { fields, lines } = JSON.parse(readFileSync(new URL('./fixtures-textract-telebirr.json', import.meta.url), 'utf8'));
    expect(readFromExpense(fields, lines)).toEqual({
      amount: 500,
      reference: 'CKD4X7P2QA',
      paidOn: '2026-12-04',
      payer: null,
      payee: 'Organizer Test (2519****1234)',
      method: 'telebirr',
      confidence: 'high',
      notes: null,
    });
  });
  it('parses the date and amount formats banks print', () => {
    expect(parseReceiptDate('04/12/2026 10:31')).toBe('2026-12-04');
    expect(parseReceiptDate('Dec 4, 2026')).toBe('2026-12-04');
    expect(parseReceiptDate('4-Dec-2026')).toBe('2026-12-04');
    expect(parseBirr('ETB 1,250.50')).toBe(1250.5);
    expect(parseBirr('-500.00 (ETB)')).toBe(500);
    expect(parseBirr('Transaction Number')).toBeNull();
  });
  it('flags a failed transfer and ignores fees', () => {
    const r = readFromExpense([], ['telebirr', 'Failed', '2,000.00 ETB', 'Service Fee:', '5.00 ETB']);
    expect(r.amount).toBe(2000);
    expect(r.confidence).toBe('low');
    expect(r.notes).toMatch(/did not go through/);
  });
});

describe('late fines', () => {
  const base = {
    equb: { id: 'e', name: 'T', amount: 1000, frequency: 'weekly' as const, startDate: '2026-12-07', drawHour: 18, inviteCode: 'X', organizerId: 'a', status: 'running' as const, createdAt: '', lateFine: 50 },
    members: ['a', 'b', 'c'].map((id, i) => ({ id, equbId: 'e', userId: id, displayName: id, position: i, joinedAt: '' })),
    rounds: [{ id: 'r1', equbId: 'e', number: 1, dueDate: '2026-12-07', status: 'drawn' as const, commitment: '', eligibleIds: [] }],
    contributions: [
      { id: '1', equbId: 'e', roundId: 'r1', memberId: 'a', amount: 1000, method: 'cash' as const, paidOn: '2026-12-07', status: 'confirmed' as const, createdAt: '' },
      { id: '2', equbId: 'e', roundId: 'r1', memberId: 'b', amount: 1000, method: 'cash' as const, paidOn: '2026-12-09', status: 'confirmed' as const, createdAt: '' },
    ],
  };
  it('fines late and missing payments once the due date has passed', () => {
    expect(finesFor(base, '2026-12-07')).toEqual([]);
    expect(finesFor(base, '2026-12-10').map((f) => f.memberId)).toEqual(['b', 'c']);
  });
  it('charges nothing without a fine', () => {
    expect(finesFor({ ...base, equb: { ...base.equb, lateFine: 0 } }, '2026-12-10')).toEqual([]);
  });
  it('validates the fine', () => {
    const ok = { name: 'x', amount: 100, frequency: 'weekly', startDate: '2026-12-07', drawHour: 18 };
    expect(validateEqubInput({ ...ok, lateFine: 50 })).toBeNull();
    expect(validateEqubInput({ ...ok, lateFine: -1 })).toMatch(/late fine/);
  });
});
