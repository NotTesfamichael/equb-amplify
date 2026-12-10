import type { ReactNode } from 'react';

export type IconName = 'round' | 'calendar' | 'cash' | 'chance' | 'board' | 'history';
export type IconTone = 'lime' | 'orange' | 'violet' | 'ink';

const GLYPHS: Record<IconName, ReactNode> = {
  round: (
    <>
      <circle cx="9" cy="9" r="3.4" />
      <circle cx="17" cy="10" r="2.4" />
      <path d="M3 20c0-3.4 2.7-6 6-6s6 2.6 6 6M15.5 20c0-2.4 1.4-4.3 3.8-4.3" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    </>
  ),
  cash: (
    <>
      <rect x="3" y="6" width="18" height="12.5" rx="2.5" />
      <circle cx="12" cy="12.2" r="2.6" />
      <path d="M6.5 9.5h.01M17.5 15h.01" />
    </>
  ),
  chance: <path d="M12 3.2l2.1 5.4 5.4 2.1-5.4 2.1L12 18.2l-2.1-5.4L4.5 10.7l5.4-2.1z" />,
  board: (
    <>
      <path d="M4 5.5h16v10.5H9l-4 3v-3H4Z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </>
  ),
  history: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.5v4.8l3.2 2" />
    </>
  ),
};

/** A big, bold icon badge for a card header. */
export function CardIcon({ name, tone = 'lime' }: { name: IconName; tone?: IconTone }) {
  return (
    <span className={`card-icon tone-${tone}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {GLYPHS[name]}
      </svg>
    </span>
  );
}
