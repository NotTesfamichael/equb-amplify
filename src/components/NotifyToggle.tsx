import { useEffect, useState } from 'react';
import { notifyOn, notifyState, notifySupported, requestNotify, setNotifyPref } from '../lib/notify';

/**
 * A bell button to turn in-app notifications on or off. First click asks the
 * browser for permission; after that it just toggles the preference.
 */
export function NotifyToggle({ className }: { className?: string }) {
  const [on, setOn] = useState(notifyOn);
  const [denied, setDenied] = useState(() => notifyState() === 'denied');

  useEffect(() => {
    const sync = () => {
      setOn(notifyOn());
      setDenied(notifyState() === 'denied');
    };
    window.addEventListener('equb-notify-change', sync);
    return () => window.removeEventListener('equb-notify-change', sync);
  }, []);

  if (!notifySupported()) return null;

  const toggle = async () => {
    if (notifyState() === 'granted') {
      setNotifyPref(!on);
      setOn(!on);
      return;
    }
    const state = await requestNotify();
    setOn(state === 'granted');
    setDenied(state === 'denied');
  };

  const label = denied
    ? 'Notifications are blocked in your browser settings'
    : on
      ? 'Turn off notifications'
      : 'Turn on notifications';

  return (
    <button
      type="button"
      className={`mode-toggle notify-toggle${on ? ' on' : ''}${className ? ` ${className}` : ''}`}
      onClick={toggle}
      disabled={denied}
      aria-label={label}
      aria-pressed={on}
      title={label}
    >
      <BellIcon off={!on} />
    </button>
  );
}

/** A line-style bell that matches the board look (currentColor, no emoji). */
function BellIcon({ off }: { off: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      {off && <line x1="3.2" y1="3.2" x2="20.8" y2="20.8" />}
    </svg>
  );
}
