import { useEffect, useRef, useState } from 'react';
import { isTrialEmail } from '../../shared/model';
import { store } from '../store';
import type { Me } from '../store/types';
import { Avatar } from './ui';

/**
 * The avatar in the mobile top bar. Tapping it opens a small menu rather than
 * signing out directly, so a single stray tap no longer logs you out.
 */
export function AccountMenu({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const demo = store.mode === 'demo';

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="acct" ref={ref}>
      <button
        type="button"
        className="avatar-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        aria-label={`Account, ${me.name}`}
      >
        <Avatar name={me.name} size={32} />
      </button>
      {open && (
        <div className="acct-menu" role="menu">
          <div className="acct-head">
            <div className="acct-name">{me.name}</div>
            <div className="acct-sub">{demo ? 'Demo mode, data stays in this browser' : isTrialEmail(me.email) ? 'Sample account' : me.email}</div>
          </div>
          <button
            type="button"
            role="menuitem"
            className="acct-item"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
          >
            {demo ? 'Switch person' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  );
}
