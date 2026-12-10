import type { DrawProof, EqubBundle, Equb, Frequency, PayMethod, ReceiptRead } from '../../shared/model';

export interface Me {
  userId: string;
  name: string;
  email?: string;
}

export interface CreateEqubInput {
  name: string;
  amount: number;
  frequency: Frequency;
  startDate: string;
  drawHour: number;
  lateFine?: number;
  payTo?: string;
  displayName: string;
  phone?: string;
}

export interface LogPaymentInput {
  equbId: string;
  roundId: string;
  amount: number;
  method: PayMethod;
  reference?: string;
  paidOn: string;
  receiptKey?: string | null;
  aiRead?: ReceiptRead | null;
}

export interface Store {
  readonly mode: 'demo' | 'cloud';
  me(): Promise<Me | null>;
  /** Last signed-in person, if remembered; the app shows it while me() confirms. */
  cachedMe?(): Me | null;
  /** The equb as last seen on this device, if any (cloud mode). */
  cachedBundle?(equbId: string): EqubBundle | null;
  signOut(): Promise<void>;
  listEqubs(): Promise<Equb[]>;
  /** Last known list for this person, if kept (shown instantly while listEqubs runs). */
  cachedEqubs?(userId: string): Equb[] | null;
  load(equbId: string): Promise<EqubBundle>;
  /** Calls back whenever anything in this equb changes (other people, other tabs). */
  watch(equbId: string, onChange: () => void): () => void;
  createEqub(input: CreateEqubInput): Promise<string>;
  joinEqub(inviteCode: string, displayName: string, phone?: string): Promise<string>;
  uploadReceipt(file: File): Promise<string>;
  receiptUrl(key: string): Promise<string | null>;
  /** null when receipt reading isn't available (demo mode without the backend). */
  readReceipt(key: string): Promise<ReceiptRead | null>;
  logPayment(input: LogPaymentInput): Promise<void>;
  reviewPayment(contributionId: string, decision: 'confirmed' | 'rejected', note?: string): Promise<void>;
  openRound(equbId: string): Promise<void>;
  /** A member agrees to drawing this round before its scheduled time. */
  approveEarlyDraw(roundId: string): Promise<void>;
  runDraw(roundId: string): Promise<void>;
  /** The winner (or the organizer for them) confirms the pot was handed over, optionally with a handover receipt. */
  confirmPayout(roundId: string, receiptKey?: string): Promise<void>;
  /** Organizer only: set where members send their contribution (free text). */
  setPayTo(equbId: string, payTo: string): Promise<void>;
  /** Post a short note to the equb's shared board; any member can. */
  postNote(equbId: string, text: string): Promise<void>;
  /** Public: anyone with the link, signed in or not. */
  drawProof(roundId: string): Promise<DrawProof>;
}

export class UserFacingError extends Error {}
