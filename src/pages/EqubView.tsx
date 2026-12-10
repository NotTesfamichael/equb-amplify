import { useMemo } from 'react';
import { currentRound, roundStates, summarize, type EqubBundle, type Member, type MemberRoundState, type Round, type RoundSummary } from '../../shared/model';
import { Shell, type ShellProps } from '../components/Shell';
import { Notice } from '../components/ui';
import { todayIso } from '../lib/format';
import { useBundle } from '../lib/hooks';
import { useNotifier } from '../lib/useNotifier';
import type { Me } from '../store/types';
import { BigScreen } from './BigScreen';
import { BoardTab } from './BoardTab';
import { DrawTab } from './DrawTab';
import { EqubSkeleton } from '../components/Skeleton';
import { HomeTab } from './HomeTab';
import { LedgerTab } from './LedgerTab';
import { MembersTab } from './MembersTab';
import { PayTab } from './PayTab';

export interface EqubCtx {
  bundle: EqubBundle;
  self: Member;
  isOrganizer: boolean;
  organizer: Member | undefined;
  round: Round | undefined;
  states: MemberRoundState[];
  summary: RoundSummary | null;
  today: string;
  reload: () => Promise<void>;
}

export function EqubView({ equbId, tab, me, shell }: { equbId: string; tab: string; me: Me; shell: ShellProps }) {
  const { bundle, error, reload } = useBundle(equbId);
  const today = todayIso();

  const ctx = useMemo<EqubCtx | null>(() => {
    if (!bundle) return null;
    const self = bundle.members.find((m) => m.userId === me.userId);
    if (!self) return null;
    const round = currentRound(bundle);
    const states = round ? roundStates(bundle, round, today) : [];
    return {
      bundle,
      self,
      isOrganizer: bundle.equb.organizerId === self.id,
      organizer: bundle.members.find((m) => m.id === bundle.equb.organizerId),
      round,
      states,
      summary: round ? summarize(states) : null,
      today,
      reload,
    };
  }, [bundle, me.userId, today, reload]);

  useNotifier(ctx);

  // The meeting screen has no app chrome around it.
  if (tab === 'screen' && ctx) return <BigScreen ctx={ctx} />;

  const pendingChecks = ctx?.isOrganizer ? ctx.bundle.contributions.filter((c) => c.status === 'pending').length : 0;

  return (
    <Shell {...shell} equb={bundle ? { id: bundle.equb.id, name: bundle.equb.name } : { id: equbId, name: '' }} tab={tab} badge={{ home: pendingChecks }}>
      {error && (
        <div className="page">
          <Notice kind="error">{error}</Notice>
          <a className="btn" href="#/">
            Back to your equbs
          </a>
        </div>
      )}
      {!error && !ctx && <EqubSkeleton tab={tab} />}
      {ctx && tab === 'home' && <HomeTab ctx={ctx} />}
      {ctx && tab === 'ledger' && <LedgerTab ctx={ctx} />}
      {ctx && tab === 'pay' && <PayTab ctx={ctx} />}
      {ctx && tab === 'draw' && <DrawTab ctx={ctx} />}
      {ctx && tab === 'board' && <BoardTab ctx={ctx} />}
      {ctx && tab === 'members' && <MembersTab ctx={ctx} />}
    </Shell>
  );
}
