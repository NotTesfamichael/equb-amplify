import { useMemo, useState } from 'react';
import { activityFor, type ActivityKind } from '../../shared/activity';
import type { EqubBundle } from '../../shared/model';
import { ethDate } from '../lib/format';
import { Am } from './ui';
import { CardIcon } from './CardIcon';

const PAGE_SIZE = 8;

/** Page numbers to show, with -1 marking a gap: 1 … 4 5 6 … 20 (current window of 1). */
function pageList(current: number, count: number): number[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const out = new Set([0, count - 1, current - 1, current, current + 1]);
  const keep = [...out].filter((p) => p >= 0 && p < count).sort((a, b) => a - b);
  const res: number[] = [];
  let prev = -2;
  for (const p of keep) {
    if (p - prev > 1) res.push(-1);
    res.push(p);
    prev = p;
  }
  return res;
}

const GROUPS: { key: string; label: string; am: string; kinds: ActivityKind[] | null }[] = [
  { key: 'all', label: 'All', am: 'ሁሉም', kinds: null },
  { key: 'pay', label: 'Payments', am: 'ክፍያ', kinds: ['logged'] },
  { key: 'confirm', label: 'Confirmations', am: 'ማረጋገጫ', kinds: ['confirmed', 'rejected'] },
  { key: 'draw', label: 'Draws', am: 'እጣ', kinds: ['drawn', 'handed'] },
  { key: 'setup', label: 'Members & rounds', am: 'አባላት', kinds: ['started', 'joined', 'opened'] },
];

/** Local calendar day and clock time of an ISO timestamp. */
function when(iso: string) {
  const d = new Date(iso);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const greg = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return { eth: ethDate(day), rest: `${greg}, ${time}` };
}

/** Everything that happened in the equb, newest first, with filters and paging. */
export function Activity({ bundle }: { bundle: EqubBundle }) {
  const items = useMemo(() => activityFor(bundle), [bundle]);
  const [group, setGroup] = useState('all');
  const [page, setPage] = useState(0);

  const active = GROUPS.find((g) => g.key === group) ?? GROUPS[0];
  const filtered = useMemo(
    () => (active.kinds ? items.filter((a) => active.kinds!.includes(a.kind)) : items),
    [items, active],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const clamped = Math.min(page, pageCount - 1);
  const start = clamped * PAGE_SIZE;
  const shown = filtered.slice(start, start + PAGE_SIZE);
  const pages = pageList(clamped, pageCount);

  function pick(key: string) {
    setGroup(key);
    setPage(0);
  }

  return (
    <section className="panel activity-panel" aria-labelledby="activity-h">
      <div className="card-head">
        <CardIcon name="history" tone="ink" />
        <h2 id="activity-h">
          What happened <Am block>የተከናወኑ ነገሮች</Am>
        </h2>
      </div>
      <p className="muted">Every step is recorded with its time, and every member sees the same list.</p>

      <div className="activity-filters" role="group" aria-label="Filter activity">
        {GROUPS.map((g) => {
          const n = g.kinds ? items.filter((a) => g.kinds!.includes(a.kind)).length : items.length;
          return (
            <button
              key={g.key}
              type="button"
              className={`chip af${g.key === group ? ' on' : ''}`}
              aria-pressed={g.key === group}
              onClick={() => pick(g.key)}
            >
              {g.label} <span className="af-n">{n}</span>
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <p className="muted">Nothing here yet.</p>
      ) : (
        <ol className="activity">
          {shown.map((a, i) => {
            const t = when(a.at);
            return (
              <li key={`${a.at}-${start + i}`} className={`act-${a.kind}`}>
                <span className="act-dot" aria-hidden="true" />
                <span className="act-text">{a.text}</span>
                <time dateTime={a.at} className="muted">
                  {t.eth} ({t.rest})
                </time>
              </li>
            );
          })}
        </ol>
      )}

      {filtered.length > PAGE_SIZE && (
        <nav className="activity-pager" aria-label="Activity pages">
          <span className="muted af-range">
            {start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} of {filtered.length}
          </span>
          <div className="pager">
            <button className="pg nav" type="button" onClick={() => setPage(clamped - 1)} disabled={clamped === 0} aria-label="Previous page">
              ‹
            </button>
            {pages.map((p, i) =>
              p === -1 ? (
                <span key={`gap-${i}`} className="pg gap" aria-hidden="true">
                  …
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  className={`pg${p === clamped ? ' on' : ''}`}
                  aria-current={p === clamped ? 'page' : undefined}
                  onClick={() => setPage(p)}
                >
                  {p + 1}
                </button>
              ),
            )}
            <button className="pg nav" type="button" onClick={() => setPage(clamped + 1)} disabled={clamped >= pageCount - 1} aria-label="Next page">
              ›
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}
