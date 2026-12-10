// Demo mode: the whole backend simulated in localStorage, so the app runs with
// no AWS account. Each browser tab signs in as its own person (sessionStorage),
// and tabs see each other's changes at once, so the live draw can be shown in
// two windows side by side. The same rules as the equb-actions Lambda apply.

import { chainHashFor, commitmentFor, genesisHash, pickWinner, randomSeed } from '../../shared/draw';
import {
  addDays,
  dueDateFor,
  makeInviteCode,
  publicName,
  validateContributionInput,
  type DrawProof,
  validateEqubInput,
  type Contribution,
  type Equb,
  type EqubBundle,
  type Member,
  type Note,
  type Round,
} from '../../shared/model';
import { UserFacingError, type CreateEqubInput, type LogPaymentInput, type Me, type Store } from './types';

const KEY = 'equb-demo-v2';
const ME_KEY = 'equb-demo-me';
const CHANNEL = 'equb-demo-change';

interface DemoUser {
  userId: string;
  name: string;
}
interface DB {
  users: DemoUser[];
  equbs: Equb[];
  members: Member[];
  rounds: Round[];
  contributions: Contribution[];
  notes: Note[];
  receipts: Record<string, string>; // key -> data URL
  secrets: Record<string, string>; // round id -> seed, never shown before the draw
}

const uuid = () => globalThis.crypto.randomUUID();
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

function read(): DB | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  const db = JSON.parse(raw) as DB;
  // Backfill fields added after this browser last seeded, so old caches don't crash.
  db.notes ??= [];
  db.contributions ??= [];
  db.rounds ??= [];
  return db;
}
function write(db: DB) {
  localStorage.setItem(KEY, JSON.stringify(db));
  // Same tab: localStorage's "storage" event only fires in *other* tabs.
  window.dispatchEvent(new Event(CHANNEL));
}

function monthsBefore(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 - n, Math.min(d, 28)));
  return t.toISOString().slice(0, 10);
}

const DEMO_PEOPLE = [
  'Almaz Tesfaye', 'Dawit Bekele', 'Hiwot Girma', 'Yonas Alemu', 'Meseret Haile', 'Biniam Tadesse',
  'Selam Worku', 'Kebede Abebe', 'Tigist Mulugeta', 'Henok Assefa', 'Rahel Desta', 'Samuel Getachew',
];

/** Merkato Traders Equb, in round 5 of 12, with the draw two days away. */
async function seedDemo(): Promise<DB> {
  const db: DB = { users: [], equbs: [], members: [], rounds: [], contributions: [], notes: [], receipts: {}, secrets: {} };
  db.users = DEMO_PEOPLE.map((name, i) => ({ userId: `demo-user-${i + 1}`, name }));
  const equbId = 'demo-merkato';
  const round5Due = addDays(today(), 2);
  const members: Member[] = db.users.map((u, i) => ({
    id: `demo-member-${String(i + 1).padStart(2, '0')}`,
    equbId,
    userId: u.userId,
    displayName: u.name,
    phone: `+251 9${String(11000000 + i * 734521).slice(0, 8)}`,
    position: i,
    joinedAt: monthsBefore(today(), 5) + 'T09:00:00.000Z',
  }));
  const equb: Equb = {
    id: equbId,
    name: 'Merkato Traders Equb',
    amount: 2000,
    frequency: 'monthly',
    startDate: monthsBefore(round5Due, 4),
    drawHour: 18,
    lateFine: 100,
    payTo: 'telebirr 0912 345 678 · Almaz Tesfaye',
    inviteCode: 'MRKT24',
    organizerId: members[0].id,
    status: 'running',
    createdAt: monthsBefore(today(), 5) + 'T08:00:00.000Z',
  };
  db.equbs.push(equb);
  db.members.push(...members);

  const winners = new Set<string>();
  let prevHash = await genesisHash(equbId);
  for (let n = 1; n <= 5; n++) {
    const id = `demo-round-${n}`;
    const seed = randomSeed();
    const eligibleIds = members.filter((m) => !winners.has(m.id)).map((m) => m.id);
    const commitment = await commitmentFor(seed, prevHash);
    const round: Round = {
      id,
      equbId,
      number: n,
      dueDate: n === 5 ? round5Due : dueDateFor(equb, n),
      status: 'open',
      commitment,
      prevHash,
      eligibleIds,
      createdAt: addDays(n === 5 ? round5Due : dueDateFor(equb, n), -6) + 'T06:00:00.000Z',
    };
    if (n < 5) {
      const r = await pickWinner({ seed, equbId, roundNumber: n, eligibleIds });
      Object.assign(round, { status: 'drawn', seed, winnerMemberId: r.winnerId, drawnAt: round.dueDate + 'T15:00:00.000Z' });
      // Rounds 1-3 handed over; round 4's winner hasn't confirmed yet.
      if (n < 4) Object.assign(round, { payoutConfirmedAt: round.dueDate + 'T17:30:00.000Z', payoutConfirmedBy: r.winnerId });
      winners.add(r.winnerId);
      prevHash = await chainHashFor({ prevHash, commitment, seed, winnerId: r.winnerId, roundNumber: n });
    } else {
      db.secrets[id] = seed;
    }
    db.rounds.push(round);

    for (const m of members) {
      // Round 5: Yonas, Biniam and Samuel haven't paid; Rahel's receipt waits for Almaz.
      if (n === 5 && [3, 5, 11].includes(m.position)) continue;
      const pending = n === 5 && m.position === 10;
      const late = n === 3 && m.position === 9;
      const paidOn = addDays(round.dueDate, late ? 3 : -((m.position % 4) + 1));
      db.contributions.push({
        id: `demo-c-${n}-${m.position}`,
        equbId,
        roundId: id,
        memberId: m.id,
        amount: 2000,
        method: m.position % 3 === 0 ? 'cbe' : m.position === 7 ? 'cash' : 'telebirr',
        reference: m.position === 7 ? null : `${m.position % 3 === 0 ? 'FT' : 'CH'}${n}${String(7 + m.position)}Q2LX${90 + m.position}`,
        paidOn,
        status: pending ? 'pending' : 'confirmed',
        createdAt: paidOn + 'T10:00:00.000Z',
        reviewedAt: pending ? null : paidOn + 'T12:00:00.000Z',
        aiRead: pending
          ? { amount: 2000, reference: 'CHK7Q2LX91', paidOn, payer: 'Rahel Desta', payee: 'Almaz Tesfaye', method: 'telebirr', confidence: 'high', notes: null }
          : null,
      });
    }
  }

  // A few notes already on the shared board.
  const at = (days: number, h = 9) => addDays(today(), -days) + `T${String(h).padStart(2, '0')}:00:00.000Z`;
  const byPos = (p: number) => members.find((m) => m.position === p)!.id;
  db.notes.push(
    { id: 'demo-note-1', equbId, memberId: byPos(0), text: 'Round 5 draw is this Thursday at 6pm. Please log your payment before then. / ረቡዕ ከምሽቱ 12 ሰዓት ዕጣ ይወጣል።', createdAt: at(2, 8) },
    { id: 'demo-note-2', equbId, memberId: byPos(1), text: 'Paid mine by telebirr, receipt uploaded.', createdAt: at(1, 10) },
    { id: 'demo-note-3', equbId, memberId: byPos(4), text: 'እናመሰግናለን! Got the pot last round, it really helped.', createdAt: at(1, 14) },
  );
  return db;
}

async function db(): Promise<DB> {
  const existing = read();
  if (existing) return existing;
  const fresh = await seedDemo();
  write(fresh);
  return fresh;
}

export const demoUsers = async (): Promise<DemoUser[]> => (await db()).users;

export function signInDemo(userId: string) {
  sessionStorage.setItem(ME_KEY, userId);
}

export async function signUpDemo(name: string): Promise<void> {
  const d = await db();
  const user = { userId: `demo-user-${uuid()}`, name: name.trim().slice(0, 60) };
  d.users.push(user);
  write(d);
  signInDemo(user.userId);
}

export async function resetDemo() {
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(ME_KEY);
  await db();
}

function memberOf(d: DB, equbId: string, userId: string) {
  return d.members.find((m) => m.equbId === equbId && m.userId === userId);
}

export class DemoStore implements Store {
  readonly mode = 'demo' as const;

  private async user(): Promise<DemoUser> {
    const me = await this.me();
    if (!me) throw new UserFacingError('Sign in first.');
    return { userId: me.userId, name: me.name };
  }

  private async organizer(d: DB, equbId: string) {
    const u = await this.user();
    const equb = d.equbs.find((e) => e.id === equbId);
    const self = equb && memberOf(d, equbId, u.userId);
    if (!equb || !self) throw new UserFacingError('You are not a member of this equb.');
    if (equb.organizerId !== self.id) throw new UserFacingError('Only the organizer can do this.');
    return { equb, self };
  }

  async me(): Promise<Me | null> {
    const id = sessionStorage.getItem(ME_KEY);
    if (!id) return null;
    const u = (await db()).users.find((x) => x.userId === id);
    return u ? { userId: u.userId, name: u.name } : null;
  }

  async signOut() {
    sessionStorage.removeItem(ME_KEY);
  }

  async listEqubs() {
    const u = await this.user();
    const d = await db();
    const mine = new Set(d.members.filter((m) => m.userId === u.userId).map((m) => m.equbId));
    return d.equbs.filter((e) => mine.has(e.id));
  }

  async load(equbId: string): Promise<EqubBundle> {
    const u = await this.user();
    const d = await db();
    const equb = d.equbs.find((e) => e.id === equbId);
    if (!equb || !memberOf(d, equbId, u.userId)) throw new UserFacingError('You are not a member of this equb.');
    return {
      equb,
      members: d.members.filter((m) => m.equbId === equbId),
      rounds: d.rounds.filter((r) => r.equbId === equbId),
      contributions: d.contributions.filter((c) => c.equbId === equbId),
      notes: d.notes.filter((n) => n.equbId === equbId),
    };
  }

  watch(_equbId: string, onChange: () => void) {
    const onStorage = (e: StorageEvent) => e.key === KEY && onChange();
    window.addEventListener('storage', onStorage);
    window.addEventListener(CHANNEL, onChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(CHANNEL, onChange);
    };
  }

  async createEqub(input: CreateEqubInput) {
    const problem = validateEqubInput(input);
    if (problem) throw new UserFacingError(problem);
    const u = await this.user();
    const d = await db();
    const equbId = uuid();
    const memberId = uuid();
    d.equbs.push({
      id: equbId,
      name: input.name.trim(),
      amount: input.amount,
      frequency: input.frequency,
      startDate: input.startDate,
      drawHour: input.drawHour,
      lateFine: input.lateFine ?? 0,
      payTo: input.payTo?.trim() || null,
      inviteCode: makeInviteCode(),
      organizerId: memberId,
      status: 'forming',
      createdAt: now(),
    });
    d.members.push({ id: memberId, equbId, userId: u.userId, displayName: input.displayName.trim() || u.name, phone: input.phone || null, position: 0, joinedAt: now() });
    write(d);
    return equbId;
  }

  async joinEqub(inviteCode: string, displayName: string, phone?: string) {
    const u = await this.user();
    const d = await db();
    const equb = d.equbs.find((e) => e.inviteCode === inviteCode.trim().toUpperCase());
    if (!equb) throw new UserFacingError('No equb has that invite code. Check it with your organizer.');
    if (memberOf(d, equb.id, u.userId)) return equb.id;
    if (equb.status !== 'forming') throw new UserFacingError('This equb has already started, so it is closed to new members.');
    const position = d.members.filter((m) => m.equbId === equb.id).length;
    d.members.push({ id: uuid(), equbId: equb.id, userId: u.userId, displayName: displayName.trim() || u.name, phone: phone || null, position, joinedAt: now() });
    write(d);
    return equb.id;
  }

  async uploadReceipt(file: File) {
    if (file.size > 5 * 1024 * 1024) throw new UserFacingError('The receipt image is larger than 5 MB.');
    const url = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(new UserFacingError('Could not read that file.'));
      r.readAsDataURL(file);
    });
    const d = await db();
    const key = `receipts/demo/${uuid()}`;
    d.receipts[key] = url;
    try {
      write(d);
    } catch {
      throw new UserFacingError('The demo keeps receipts in your browser, and it is full. Use a smaller image.');
    }
    return key;
  }

  async receiptUrl(key: string) {
    return (await db()).receipts[key] ?? null;
  }

  async readReceipt() {
    // Reading receipts uses Amazon Nova on Bedrock, which needs the deployed backend.
    return null;
  }

  async logPayment(input: LogPaymentInput) {
    const problem = validateContributionInput(input);
    if (problem) throw new UserFacingError(problem);
    const u = await this.user();
    const d = await db();
    const equb = d.equbs.find((e) => e.id === input.equbId);
    const self = equb && memberOf(d, input.equbId, u.userId);
    if (!equb || !self) throw new UserFacingError('You are not a member of this equb.');
    if (!d.rounds.some((r) => r.id === input.roundId && r.equbId === equb.id)) throw new UserFacingError('That round is not part of this equb.');
    const isOrganizer = equb.organizerId === self.id;
    d.contributions.push({
      id: uuid(),
      equbId: equb.id,
      roundId: input.roundId,
      memberId: self.id,
      amount: input.amount,
      method: input.method,
      reference: input.reference?.trim() || null,
      paidOn: input.paidOn,
      receiptKey: input.receiptKey ?? null,
      aiRead: input.aiRead ?? null,
      status: isOrganizer ? 'confirmed' : 'pending',
      createdAt: now(),
      reviewedAt: isOrganizer ? now() : null,
    });
    write(d);
  }

  async reviewPayment(contributionId: string, decision: 'confirmed' | 'rejected', note?: string) {
    const d = await db();
    const c = d.contributions.find((x) => x.id === contributionId);
    if (!c) throw new UserFacingError('That payment does not exist.');
    await this.organizer(d, c.equbId);
    if (c.status !== 'pending') throw new UserFacingError('This payment has already been checked.');
    Object.assign(c, { status: decision, reviewedAt: now(), note: note?.slice(0, 200) || null });
    write(d);
  }

  async openRound(equbId: string) {
    const d = await db();
    const { equb } = await this.organizer(d, equbId);
    const members = d.members.filter((m) => m.equbId === equbId);
    const rounds = d.rounds.filter((r) => r.equbId === equbId);
    if (rounds.some((r) => r.status === 'open')) throw new UserFacingError('Finish the current round with its draw before opening the next one.');
    if (equb.status === 'finished' || rounds.length >= members.length) throw new UserFacingError('Every member has received the pot. This equb is finished.');
    if (members.length < 2) throw new UserFacingError('Invite at least one more member before the first round.');
    const winners = new Set(rounds.map((r) => r.winnerMemberId).filter(Boolean));
    const id = uuid();
    const seed = randomSeed();
    d.secrets[id] = seed;
    const number = rounds.length + 1;
    const prev = rounds
      .filter((r) => r.status === 'drawn' && r.seed && r.winnerMemberId)
      .sort((a, b) => b.number - a.number)[0];
    const prevHash = prev
      ? await chainHashFor({ prevHash: prev.prevHash, commitment: prev.commitment, seed: prev.seed!, winnerId: prev.winnerMemberId!, roundNumber: prev.number })
      : await genesisHash(equb.id);
    d.rounds.push({
      id,
      equbId,
      number,
      dueDate: dueDateFor(equb, number),
      status: 'open',
      commitment: await commitmentFor(seed, prevHash),
      prevHash,
      eligibleIds: members.filter((m) => !winners.has(m.id)).map((m) => m.id),
      createdAt: now(),
    });
    equb.status = 'running';
    write(d);
  }

  async approveEarlyDraw(roundId: string) {
    const u = await this.user();
    const d = await db();
    const round = d.rounds.find((r) => r.id === roundId);
    if (!round) throw new UserFacingError('That round does not exist.');
    const self = memberOf(d, round.equbId, u.userId);
    if (!self) throw new UserFacingError('You are not a member of this equb.');
    if (round.status !== 'open') throw new UserFacingError('This round has already been drawn.');
    round.earlyDrawVotes = Array.from(new Set([...(round.earlyDrawVotes ?? []).filter((v): v is string => !!v), self.id]));
    write(d);
  }

  async runDraw(roundId: string) {
    const d = await db();
    const round = d.rounds.find((r) => r.id === roundId);
    if (!round) throw new UserFacingError('That round does not exist.');
    const { equb } = await this.organizer(d, round.equbId);
    if (round.status !== 'open') throw new UserFacingError('This round has already been drawn.');
    // No early-draw wait here: the offline demo draws right away, like a try-it equb.
    const seed = d.secrets[round.id];
    const r = await pickWinner({ seed, equbId: equb.id, roundNumber: round.number, eligibleIds: round.eligibleIds });
    Object.assign(round, { status: 'drawn', seed, winnerMemberId: r.winnerId, drawnAt: now() });
    delete d.secrets[round.id];
    if (round.number >= d.members.filter((m) => m.equbId === equb.id).length) equb.status = 'finished';
    write(d);
  }

  async confirmPayout(roundId: string, receiptKey?: string) {
    const u = await this.user();
    const d = await db();
    const round = d.rounds.find((r) => r.id === roundId);
    if (!round) throw new UserFacingError('That round does not exist.');
    const equb = d.equbs.find((e) => e.id === round.equbId)!;
    const self = memberOf(d, equb.id, u.userId);
    if (!self) throw new UserFacingError('You are not a member of this equb.');
    if (round.status !== 'drawn') throw new UserFacingError('This round has not been drawn yet.');
    if (self.id !== round.winnerMemberId && self.id !== equb.organizerId) throw new UserFacingError('Only the winner or the organizer can confirm the payout.');
    if (round.payoutConfirmedAt) return;
    Object.assign(round, { payoutConfirmedAt: now(), payoutConfirmedBy: self.id, payoutReceiptKey: receiptKey?.trim() || null });
    write(d);
  }

  async setPayTo(equbId: string, payTo: string) {
    const u = await this.user();
    const d = await db();
    const equb = d.equbs.find((e) => e.id === equbId);
    if (!equb) throw new UserFacingError('That equb does not exist.');
    const self = memberOf(d, equbId, u.userId);
    if (!self || equb.organizerId !== self.id) throw new UserFacingError('Only the organizer can set the payment account.');
    equb.payTo = payTo.trim().slice(0, 200) || null;
    write(d);
  }

  async postNote(equbId: string, text: string) {
    const u = await this.user();
    const d = await db();
    const equb = d.equbs.find((e) => e.id === equbId);
    const self = equb && memberOf(d, equbId, u.userId);
    if (!equb || !self) throw new UserFacingError('You are not a member of this equb.');
    const body = text.trim().slice(0, 500);
    if (!body) throw new UserFacingError('Write something first.');
    d.notes.push({ id: uuid(), equbId, memberId: self.id, text: body, createdAt: now() });
    write(d);
  }

  async drawProof(roundId: string): Promise<DrawProof> {
    const d = await db();
    const round = d.rounds.find((r) => r.id === roundId);
    if (!round) throw new UserFacingError('There is no draw at this link. Demo draws only exist in the browser that made them.');
    const equb = d.equbs.find((e) => e.id === round.equbId)!;
    const members = d.members.filter((m) => m.equbId === equb.id);
    const drawn = round.status === 'drawn';
    return {
      equbId: equb.id,
      equbName: equb.name,
      roundNumber: round.number,
      totalRounds: members.length,
      dueDate: round.dueDate,
      pot: equb.amount * members.length,
      status: round.status,
      commitment: round.commitment,
      prevHash: round.prevHash ?? null,
      seed: drawn ? (round.seed ?? null) : null,
      eligible: round.eligibleIds.map((id) => ({ id, name: publicName(members.find((m) => m.id === id)?.displayName ?? 'Member') })),
      winnerId: drawn ? (round.winnerMemberId ?? null) : null,
      drawnAt: round.drawnAt ?? null,
      payoutConfirmedAt: round.payoutConfirmedAt ?? null,
    };
  }
}
