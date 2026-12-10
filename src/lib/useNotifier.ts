import { useEffect, useRef } from 'react';
import { firstName } from './format';
import { notify } from './notify';
import type { EqubCtx } from '../pages/EqubView';

/**
 * Fires a browser notification when something new happens in the equb while the
 * app is open but the tab is in the background: a note someone else posted to
 * the board, or a round being drawn. The first render only records a baseline,
 * so opening the app never spams you with the backlog.
 */
export function useNotifier(ctx: EqubCtx | null) {
  const seenNotes = useRef<Set<string> | null>(null);
  const drawnRounds = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!ctx) return;
    const { bundle, self } = ctx;
    const byId = new Map(bundle.members.map((m) => [m.id, m]));

    const noteIds = new Set(bundle.notes.map((n) => n.id));
    const drawnIds = new Set(bundle.rounds.filter((r) => r.status === 'drawn').map((r) => r.id));

    // Baseline on first run: remember what's already here, notify nothing.
    if (seenNotes.current === null || drawnRounds.current === null) {
      seenNotes.current = noteIds;
      drawnRounds.current = drawnIds;
      return;
    }

    // Only surface a notification when the tab is in the background; if it's
    // in front, the change is already on screen.
    const backgrounded = typeof document !== 'undefined' && document.hidden;

    for (const n of bundle.notes) {
      if (seenNotes.current.has(n.id)) continue;
      if (n.memberId === self.id) continue; // your own note
      if (backgrounded) {
        const who = firstName(byId.get(n.memberId)?.displayName ?? 'A member');
        notify(`${who} posted to the board`, n.text, `note-${n.id}`);
      }
    }

    for (const r of bundle.rounds) {
      if (r.status !== 'drawn') continue;
      if (drawnRounds.current.has(r.id)) continue;
      if (backgrounded) {
        const w = firstName(byId.get(r.winnerMemberId ?? '')?.displayName ?? 'A member');
        notify(`Round ${r.number} is drawn`, `${w} won this round.`, `draw-${r.id}`);
      }
    }

    seenNotes.current = noteIds;
    drawnRounds.current = drawnIds;
  }, [ctx]);
}
