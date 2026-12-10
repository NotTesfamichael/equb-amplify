// Plain data types and the ledger rules. No I/O here: the browser and the
// Lambda functions both use these, so a rule lives in exactly one place.

export type Frequency = 'weekly' | 'biweekly' | 'monthly';
export type EqubStatus = 'forming' | 'running' | 'finished';
export type RoundStatus = 'open' | 'drawn';
export type PayMethod = 'telebirr' | 'cbe' | 'cash' | 'other';
export type ContributionStatus = 'pending' | 'confirmed' | 'rejected';

export interface Equb {
  id: string;
  name: string;
  amount: number; // birr per member per round
  frequency: Frequency;
  startDate: string; // YYYY-MM-DD, due date of round 1
  drawHour: number; // 0..23, local time of the draw on the due date
  inviteCode: string;
  organizerId: string; // Member id of the organizer
  status: EqubStatus;
  /** Birr charged once per round to a member who pays after the due date; 0 or missing = none. */
  lateFine?: number | null;
  /** Where members send their contribution: the organizer's account, free text (e.g. "telebirr 0912 345 678" or "CBE 1000123456789, Hanna G."). */
  payTo?: string | null;
  createdAt: string;
}

export interface Member {
  id: string;
  equbId: string;
  userId: string;
  displayName: string;
  phone?: string | null;
  position: number; // joining order, 0-based
  joinedAt: string;
}

export interface Round {
  id: string;
  equbId: string;
  number: number; // 1-based
  dueDate: string; // YYYY-MM-DD
  status: RoundStatus;
  /** sha256(seed), or sha256(seed|prevHash) once rounds are chained. Published when the round opens. */
  commitment: string;
  /** The previous round's chain hash (genesis for round 1) that this round's commitment binds. */
  prevHash?: string | null;
  /** Revealed only after the draw. */
  seed?: string | null;
  eligibleIds: string[];
  winnerMemberId?: string | null;
  drawnAt?: string | null;
  payoutConfirmedAt?: string | null;
  /** Member id of whoever confirmed: the winner, or the organizer for them. */
  payoutConfirmedBy?: string | null;
  /** S3 key of the handover receipt the organizer/winner attached as proof. */
  payoutReceiptKey?: string | null;
  /** Member ids who agreed to draw this round before its scheduled time. */
  earlyDrawVotes?: (string | null)[] | null;
  /** When the round was opened (the record's creation time). */
  createdAt?: string | null;
}

/** What anyone with a draw's link may see, signed in or not. */
export interface DrawProof {
  equbId: string;
  equbName: string;
  roundNumber: number;
  totalRounds: number;
  dueDate: string;
  pot: number;
  status: RoundStatus;
  commitment: string;
  prevHash: string | null;
  seed: string | null;
  /** Members in the draw; names shortened to first name and initial. */
  eligible: { id: string; name: string }[];
  winnerId: string | null;
  drawnAt: string | null;
  payoutConfirmedAt: string | null;
}

/** "Hiwot Girma" -> "Hiwot G." for public pages. */
export function publicName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]!.toUpperCase()}.` : first ?? '';
}

export interface ReceiptRead {
  amount: number | null;
  reference: string | null;
  paidOn: string | null; // YYYY-MM-DD
  payer: string | null;
  payee: string | null;
  method: PayMethod | null;
  confidence: 'high' | 'medium' | 'low';
  notes?: string | null;
}

export interface Contribution {
  id: string;
  equbId: string;
  roundId: string;
  memberId: string;
  amount: number;
  method: PayMethod;
  reference?: string | null;
  paidOn: string;
  receiptKey?: string | null;
  aiRead?: ReceiptRead | null;
  status: ContributionStatus;
  createdAt: string;
  reviewedAt?: string | null;
  note?: string | null;
}

/** A note on the equb's shared board, written by a member for everyone to see. */
export interface Note {
  id: string;
  equbId: string;
  memberId: string;
  text: string;
  createdAt?: string | null;
}

export interface EqubBundle {
  equb: Equb;
  members: Member[];
  rounds: Round[];
  contributions: Contribution[];
  notes: Note[];
  /** True for the copy from this device's last visit, shown until the fresh one loads. */
  fromCache?: boolean;
}

// ---------- schedule ----------

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, lastDay));
  return t.toISOString().slice(0, 10);
}

/** Due date of round `n` (1-based). Monthly rounds keep the day of the month. */
export function dueDateFor(equb: Pick<Equb, 'startDate' | 'frequency'>, n: number): string {
  if (equb.frequency === 'monthly') return addMonths(equb.startDate, n - 1);
  return addDays(equb.startDate, (n - 1) * (equb.frequency === 'weekly' ? 7 : 14));
}

export function potFor(equb: Equb, members: Member[]): number {
  return equb.amount * members.length;
}

/**
 * The scheduled draw instant (epoch ms) for a round, read in Addis Ababa time
 * (UTC+3). Client and server both use this so "drawing early" means the same
 * moment wherever the viewer's clock is set.
 */
export function drawInstant(dueDate: string, drawHour: number): number {
  return Date.parse(`${dueDate}T${String(drawHour).padStart(2, '0')}:00:00+03:00`);
}

/** Members who still have to agree before an early draw can run (unanimous). */
export function earlyDrawPending(members: Pick<Member, 'id'>[], votes: (string | null)[] | null | undefined): Member['id'][] {
  const agreed = new Set((votes ?? []).filter((v): v is string => !!v));
  return members.filter((m) => !agreed.has(m.id)).map((m) => m.id);
}

// ---------- ledger ----------

export type CellState = 'paid' | 'pending' | 'late' | 'due' | 'future' | 'rejected';

export interface MemberRoundState {
  member: Member;
  state: CellState;
  contribution?: Contribution;
  won: boolean; // won this round
}

/** Best contribution for a member in a round: confirmed > pending > rejected. */
export function contributionFor(contributions: Contribution[], roundId: string, memberId: string): Contribution | undefined {
  const rank: Record<ContributionStatus, number> = { confirmed: 3, pending: 2, rejected: 1 };
  return contributions
    .filter((c) => c.roundId === roundId && c.memberId === memberId)
    .sort((a, b) => rank[b.status] - rank[a.status] || b.createdAt.localeCompare(a.createdAt))[0];
}

export function cellState(round: Round | undefined, c: Contribution | undefined, today: string): CellState {
  if (!round) return 'future';
  if (c?.status === 'confirmed') return 'paid';
  if (c?.status === 'pending') return 'pending';
  if (today > round.dueDate) return 'late';
  if (c?.status === 'rejected') return 'rejected';
  return 'due';
}

export function roundStates(bundle: EqubBundle, round: Round, today: string): MemberRoundState[] {
  return [...bundle.members]
    .sort((a, b) => a.position - b.position)
    .map((member) => {
      const contribution = contributionFor(bundle.contributions, round.id, member.id);
      return { member, contribution, state: cellState(round, contribution, today), won: round.winnerMemberId === member.id };
    });
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}

export function currentRound(bundle: EqubBundle): Round | undefined {
  const sorted = [...bundle.rounds].sort((a, b) => a.number - b.number);
  return sorted.find((r) => r.status === 'open') ?? sorted[sorted.length - 1];
}

/** Members who have not won any round yet. */
export function eligibleMembers(bundle: EqubBundle): Member[] {
  const winners = new Set(bundle.rounds.map((r) => r.winnerMemberId).filter(Boolean));
  return bundle.members.filter((m) => !winners.has(m.id));
}

export function wonRound(bundle: EqubBundle, memberId: string): number | undefined {
  return bundle.rounds.find((r) => r.winnerMemberId === memberId)?.number;
}

export interface RoundSummary {
  paid: number;
  pending: number;
  late: number;
  due: number;
  total: number;
  collected: number; // birr confirmed
}

export function summarize(states: MemberRoundState[]): RoundSummary {
  const s: RoundSummary = { paid: 0, pending: 0, late: 0, due: 0, total: states.length, collected: 0 };
  for (const x of states) {
    if (x.state === 'paid') {
      s.paid++;
      s.collected += x.contribution?.amount ?? 0;
    } else if (x.state === 'pending') s.pending++;
    else if (x.state === 'late') s.late++;
    else s.due++;
  }
  return s;
}

/** Reminder days: two days before, on the day, then every third day while late (1, 4, 7... days late). */
export function shouldRemind(daysUntilDue: number): boolean {
  return daysUntilDue === 2 || daysUntilDue === 0 || (daysUntilDue < 0 && -daysUntilDue % 3 === 1);
}

// ---------- validation shared by the client and the server ----------

export function validateEqubInput(input: { name: string; amount: number; frequency: string; startDate: string; drawHour: number; lateFine?: number | null }): string | null {
  if (!input.name.trim() || input.name.trim().length > 80) return 'Give the equb a name of up to 80 characters.';
  if (!Number.isInteger(input.amount) || input.amount < 10 || input.amount > 10_000_000) return 'The amount must be a whole number of birr between 10 and 10,000,000.';
  if (!['weekly', 'biweekly', 'monthly'].includes(input.frequency)) return 'Choose weekly, every two weeks, or monthly.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) return 'Pick the first due date.';
  if (!Number.isInteger(input.drawHour) || input.drawHour < 0 || input.drawHour > 23) return 'Pick a draw time.';
  const fine = input.lateFine ?? 0;
  if (!Number.isInteger(fine) || fine < 0 || fine > 1_000_000) return 'The late fine must be a whole number of birr, 0 for none.';
  return null;
}

export function validateContributionInput(input: { amount: number; method: string; paidOn: string; reference?: string | null }): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return 'Enter the amount you paid.';
  if (!['telebirr', 'cbe', 'cash', 'other'].includes(input.method)) return 'Choose how you paid.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn)) return 'Enter the date you paid.';
  if (input.method !== 'cash' && !input.reference?.trim()) return 'Enter the transaction reference from your receipt.';
  if ((input.reference ?? '').length > 64) return 'The reference is too long.';
  return null;
}

export function makeInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
  const buf = new Uint8Array(6);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => alphabet[b % alphabet.length]).join('');
}

/** Try-it accounts: throwaway sign-ins made by "Try it as the organizer". */
export const TRIAL = {
  /** Their emails end with this domain; nobody receives mail there. */
  domain: 'demo.equb.app',
  /** At most this many exist at once; the nightly cleanup keeps it to about a day's worth. */
  limit: 200,
  /** Deleted, with the sample equbs they organize, once older than this. */
  maxAgeHours: 24,
} as const;

export const isTrialEmail = (email: string | undefined) => !!email?.endsWith(`@${TRIAL.domain}`);

export const trialExpired = (createdAt: Date, now: Date, maxAgeHours: number = TRIAL.maxAgeHours) =>
  now.getTime() - createdAt.getTime() > maxAgeHours * 3600_000;

// ---------- late fines ----------

export interface Fine {
  memberId: string;
  roundId: string;
  roundNumber: number;
  amount: number;
}

/**
 * Fines owed under the equb's late-fine rule: once per round, for each member
 * with no payment dated on or before the due date (a rejected one doesn't
 * count), once the due date has passed. Only a record: like payments, fines
 * are paid outside the app.
 */
export function finesFor(bundle: EqubBundle, today: string): Fine[] {
  const fine = bundle.equb.lateFine ?? 0;
  if (fine <= 0) return [];
  const out: Fine[] = [];
  for (const r of [...bundle.rounds].sort((a, b) => a.number - b.number)) {
    if (today <= r.dueDate) continue;
    for (const m of bundle.members) {
      const c = contributionFor(bundle.contributions, r.id, m.id);
      const onTime = !!c && c.status !== 'rejected' && c.paidOn <= r.dueDate;
      if (!onTime) out.push({ memberId: m.id, roundId: r.id, roundNumber: r.number, amount: fine });
    }
  }
  return out;
}
