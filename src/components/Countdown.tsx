import { useNow } from '../lib/hooks';

const pad = (n: number) => String(n).padStart(2, '0');

export function Countdown({ to }: { to: Date }) {
  const now = useNow();
  let s = Math.max(0, Math.round((to.getTime() - now) / 1000));
  const d = Math.floor(s / 86400);
  s %= 86400;
  const h = Math.floor(s / 3600);
  s %= 3600;
  const m = Math.floor(s / 60);
  const sec = s % 60;
  const done = to.getTime() <= now;
  return (
    <div className="countdown" role="timer" aria-label={done ? 'Draw time has come' : `${d} days ${h} hours ${m} minutes left`}>
      {[
        [d, 'days'],
        [h, 'hours'],
        [m, 'min'],
        [sec, 'sec'],
      ].map(([v, l]) => (
        <div key={l as string}>
          <span className="num">{pad(v as number)}</span>
          <small>{l}</small>
        </div>
      ))}
    </div>
  );
}
