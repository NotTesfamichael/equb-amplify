import { useState } from 'react';

type Mode = 'light' | 'dark';

function current(): Mode {
  return document.documentElement.getAttribute('data-mode') === 'light' ? 'light' : 'dark';
}

/** Light/dark switch. Persists the choice; the initial value is set in index.html before paint. */
export function ModeToggle({ className }: { className?: string }) {
  const [mode, setMode] = useState<Mode>(current);
  const toggle = () => {
    const next: Mode = mode === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-mode', next);
    try {
      localStorage.setItem('equb-mode', next);
    } catch {
      // private mode etc. — the switch still works for this session
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'light' ? '#F6F7F9' : '#0A0B0D');
    setMode(next);
  };
  const toLight = mode === 'dark';
  return (
    <button
      type="button"
      className={`mode-toggle${className ? ` ${className}` : ''}`}
      onClick={toggle}
      aria-label={toLight ? 'Switch to light mode' : 'Switch to dark mode'}
      title={toLight ? 'Light mode' : 'Dark mode'}
    >
      <span aria-hidden="true">{toLight ? '☀' : '☾'}</span>
    </button>
  );
}
