// The Board look: a clean card UI crossed with a split-flap departures board.
// Everything is posted publicly, numbers are the hero.

import { useEffect, useRef } from 'react';
import { cellState, contributionFor } from '../../shared/model';
import { firstName } from '../lib/format';
import type { EqubCtx } from '../pages/EqubView';
import type { DrawStageProps } from './index';

const LABEL: Record<string, string> = {
  paid: 'paid',
  pending: 'sent, waiting for a check',
  late: 'late',
  due: 'not paid yet',
  rejected: 'payment not accepted',
  future: 'not yet due',
  won: 'won the pot',
};

export function BoardDots({ ctx }: { ctx: EqubCtx }) {
  return (
    <div className="dots" role="list" aria-label="Payments this round">
      {ctx.states.map((s) => (
        <i key={s.member.id} role="listitem" className={s.state} title={`${s.member.displayName}: ${LABEL[s.state]}`}>
          <span className="sr-only">{`${s.member.displayName}: ${LABEL[s.state]}`}</span>
        </i>
      ))}
    </div>
  );
}

export function BoardLedger({ ctx }: { ctx: EqubCtx }) {
  const { bundle, today } = ctx;
  const members = [...bundle.members].sort((a, b) => a.position - b.position);
  const total = members.length;
  const current = ctx.round?.number;
  return (
    <div className="gridwrap">
      <table className="board">
        <caption className="sr-only">Payments by member and round</caption>
        <thead>
          <tr>
            <th className="nm" scope="col">
              Member
            </th>
            {Array.from({ length: total }, (_, i) => (
              <th key={i} scope="col" className={i + 1 === current ? 'now' : undefined}>
                {i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.id}>
              <th className="nm" scope="row">
                {firstName(m.displayName)} {m.displayName.split(/\s+/)[1]?.[0] ?? ''}
                {m.displayName.split(/\s+/)[1] ? '.' : ''}
              </th>
              {Array.from({ length: total }, (_, i) => {
                const round = bundle.rounds.find((r) => r.number === i + 1);
                const c = round ? contributionFor(bundle.contributions, round.id, m.id) : undefined;
                let st: string = cellState(round, c, today);
                if (round?.winnerMemberId === m.id) st = 'won';
                return (
                  <td key={i} className={`c ${st}`} title={`${m.displayName}, round ${i + 1}: ${LABEL[st]}`}>
                    <span className="sr-only">{LABEL[st]}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- the draw: a split-flap departures board ----------

const ALPHA = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const COLS = 10;

function normalize(s: string) {
  return s
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z0-9 ]/g, ' ');
}
const lines = (a: string, b: string) => (normalize(a).padEnd(COLS).slice(0, COLS) + normalize(b).padEnd(COLS).slice(0, COLS));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function SplitFlap({ members, eligibleIds, winnerId, play, roundNumber, onDone }: DrawStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const cells = useRef<HTMLDivElement[]>([]);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  // Build the tiles once.
  useEffect(() => {
    const el = host.current!;
    el.innerHTML = '';
    cells.current = [];
    for (let r = 0; r < 2; r++) {
      const row = document.createElement('div');
      row.className = 'flaprow';
      for (let c = 0; c < COLS; c++) {
        const fc = document.createElement('div');
        fc.className = 'fc';
        fc.dataset.c = ' ';
        fc.innerHTML = '<span class="h top"><b> </b></span><span class="h bot"><b> </b></span>';
        row.appendChild(fc);
        cells.current.push(fc);
      }
      el.appendChild(row);
    }
  }, []);

  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cancelled = false;
    const setNow = (cell: HTMLDivElement, ch: string) => {
      cell.dataset.c = ch;
      cell.querySelector('.h.top b')!.textContent = ch;
      cell.querySelector('.h.bot b')!.textContent = ch;
    };
    const show = (text: string) => cells.current.forEach((c, i) => setNow(c, text[i] ?? ' '));
    const flip = (cell: HTMLDivElement, ch: string, half: number) => {
      const cur = cell.dataset.c ?? ' ';
      if (cur === ch || cancelled) return Promise.resolve();
      cell.querySelectorAll('.ft,.fb').forEach((n) => n.remove());
      cell.dataset.c = ch;
      cell.querySelector('.h.top b')!.textContent = ch;
      const ft = document.createElement('span');
      ft.className = 'h top ft';
      ft.innerHTML = `<b>${cur}</b>`;
      const fb = document.createElement('span');
      fb.className = 'h bot fb';
      fb.innerHTML = `<b>${ch}</b>`;
      ft.style.setProperty('--d', `${half}ms`);
      fb.style.setProperty('--d', `${half}ms`);
      cell.append(ft, fb);
      return new Promise<void>((res) =>
        setTimeout(() => {
          if (cell.dataset.c === ch) cell.querySelector('.h.bot b')!.textContent = ch;
          ft.remove();
          fb.remove();
          res();
        }, half * 2 + 8),
      );
    };
    const stepTo = async (cell: HTMLDivElement, target: string, half: number) => {
      let i = ALPHA.indexOf(cell.dataset.c ?? ' ');
      if (i < 0) i = 0;
      if (ALPHA.indexOf(target) < 0) return setNow(cell, target);
      while (ALPHA[i] !== target && !cancelled) {
        i = (i + 1) % ALPHA.length;
        await flip(cell, ALPHA[i], half);
      }
    };

    const winner = members.find((m) => m.id === winnerId);
    const name = (n: string) => {
      const [a, ...rest] = n.split(/\s+/);
      return lines(a ?? '', rest.join(' '));
    };

    if (!winner) {
      show(lines(`ROUND ${roundNumber}`, `${eligibleIds.length} IN DRAW`));
      return;
    }
    if (!play || reduce) {
      show(name(winner.displayName));
      host.current?.classList.add('won');
      if (play) doneRef.current?.();
      return;
    }

    host.current?.classList.remove('won');
    void (async () => {
      const pool = members.filter((m) => eligibleIds.includes(m.id)).sort(() => Math.random() - 0.5);
      const t0 = performance.now();
      let k = 0;
      while (performance.now() - t0 < 2600 && !cancelled && pool.length) {
        const txt = name(pool[k++ % pool.length].displayName);
        cells.current.forEach((c, i) => setTimeout(() => void flip(c, txt[i], 45), (i % COLS) * 14));
        await sleep(k < 10 ? 150 : 150 + (k - 10) * 22);
      }
      await sleep(180);
      const txt = name(winner.displayName);
      await Promise.all(cells.current.map((c, i) => sleep((i % COLS) * 110 + Math.floor(i / COLS) * 40).then(() => stepTo(c, txt[i], 28))));
      if (cancelled) return;
      host.current?.classList.add('won');
      doneRef.current?.();
    })();
    return () => {
      cancelled = true;
    };
  }, [winnerId, play, members, eligibleIds, roundNumber]);

  const winner = members.find((m) => m.id === winnerId);
  return (
    <div className="flapframe">
      <div className="flaps" ref={host} aria-hidden="true" />
      <p className="sr-only" aria-live="assertive">
        {winner && !play ? `${winner.displayName} wins.` : ''}
      </p>
    </div>
  );
}
