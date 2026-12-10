import type { Member } from '../../shared/model';
import type { EqubCtx } from '../pages/EqubView';
import { BoardDots, BoardLedger, SplitFlap } from './board';

export interface DrawStageProps {
  members: Member[]; // everyone, in joining order
  eligibleIds: string[];
  winnerId: string | null;
  /** true: animate to the winner now. false: show the final state at once. */
  play: boolean;
  pot: number;
  roundNumber: number;
  onDone?: () => void;
}

export const RoundProgress = ({ ctx }: { ctx: EqubCtx }) => <BoardDots ctx={ctx} />;
export const LedgerGrid = ({ ctx }: { ctx: EqubCtx }) => <BoardLedger ctx={ctx} />;
export const DrawStage = (props: DrawStageProps) => <SplitFlap {...props} />;
