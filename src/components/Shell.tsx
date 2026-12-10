import type { ReactNode } from 'react';
import { isTrialEmail } from '../../shared/model';
import { useOnline } from '../lib/hooks';
import { store } from '../store';
import type { Me } from '../store/types';
import { Am, Avatar, Mark } from './ui';
import { AccountMenu } from './AccountMenu';
import { Sk } from './Skeleton';
import { ModeToggle } from './ModeToggle';
import { NotifyToggle } from './NotifyToggle';

export interface ShellProps {
  me: Me;
  onSignOut: () => void;
}

export const TABS = [
  { id: 'home', label: 'Home', am: 'መነሻ', icon: <path d="M12 3 21 12 12 21 3 12Z" /> },
  { id: 'ledger', label: 'Ledger', am: 'መዝገብ', icon: <path d="M4 6h16M4 12h16M4 18h16M10 4v16" /> },
  { id: 'pay', label: 'Pay', am: 'ክፍያ', icon: <path d="M12 5v14M5 12h14" /> },
  { id: 'draw', label: 'Draw', am: 'ዕጣ', icon: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="4" r="2" fill="currentColor" /></> },
  { id: 'board', label: 'Board', am: 'ሰሌዳ', icon: <path d="M4 5h16v11H9l-4 3v-3H4Z" /> },
  { id: 'members', label: 'Members', am: 'አባላት', icon: <><circle cx="9" cy="9" r="3.5" /><circle cx="17" cy="10" r="2.5" /><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15 20c0-2.5 1.5-4.5 4-4.5" /></> },
] as const;

function NavIcon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      {children}
    </svg>
  );
}

export function Shell({
  me,
  onSignOut,
  equb,
  tab,
  badge,
  children,
}: ShellProps & { equb?: { id: string; name: string }; tab?: string; badge?: Partial<Record<string, number>>; children: ReactNode }) {
  const online = useOnline();
  return (
    <div className={equb ? 'app has-equb' : 'app'}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <aside className="side" aria-label="Sidebar">
        <a className="brand" href="#/" aria-label="Equb home, all your equbs">
          <Mark size={26} />
          <span>
            Equb <Am>ዕቁብ</Am>
          </span>
        </a>
        {equb && (
          <div className="side-equb">
            <a className="side-back" href="#/">
              All my equbs
            </a>
            <div className="side-equb-name">{equb.name || <Sk w="70%" h={16} />}</div>
          </div>
        )}
        {equb && (
          <nav className="side-nav" aria-label="Equb">
            {TABS.map((t) => (
              <a key={t.id} href={`#/e/${equb.id}/${t.id}`} aria-current={tab === t.id ? 'page' : undefined}>
                <NavIcon>{t.icon}</NavIcon>
                <span>
                  {t.label} <Am>{t.am}</Am>
                </span>
                {badge?.[t.id] ? <b className="nav-badge">{badge[t.id]}</b> : null}
              </a>
            ))}
          </nav>
        )}
        <div className="side-foot">
          <div className="side-user">
            <Avatar name={me.name} />
            <div>
              <div className="side-user-name">{me.name}</div>
              <div className="side-user-mode">{store.mode === 'demo' ? 'Demo mode, data stays in this browser' : isTrialEmail(me.email) ? 'Sample account' : me.email}</div>
            </div>
          </div>
          <div className="side-foot-row">
            <button type="button" className="btn ghost small" onClick={onSignOut}>
              {store.mode === 'demo' ? 'Switch person' : 'Sign out'}
            </button>
            {equb && <NotifyToggle />}
            <ModeToggle />
          </div>
        </div>
      </aside>

      <header className="topbar">
        <div className="topbar-row">
          <a className="brand" href="#/" aria-label="Equb home, all your equbs">
            <Mark />
            <span>Equb</span>
          </a>
          {equb && <span className="topbar-equb">{equb.name || <Sk w="9em" h={14} className="sk-inline" />}</span>}
          {equb && <NotifyToggle className="topbar-mode" />}
          <ModeToggle className="topbar-mode" />
          <AccountMenu me={me} onSignOut={onSignOut} />
        </div>
      </header>

      <main id="main" className="main">
        {!online && store.mode === 'cloud' && (
          <div className="offline" role="status">
            You're offline. This is what was loaded last; payments and the draw need a connection. <span lang="am">ከመስመር ውጭ ነዎት</span>
          </div>
        )}
        {children}
      </main>

      {equb && (
        <nav className="tabbar" aria-label="Equb">
          {TABS.filter((t) => t.id !== 'members').map((t) => (
            <a key={t.id} href={`#/e/${equb.id}/${t.id}`} aria-current={tab === t.id ? 'page' : undefined}>
              <NavIcon>{t.icon}</NavIcon>
              {t.label}
              <Am>{t.am}</Am>
              {badge?.[t.id] ? <b className="nav-badge">{badge[t.id]}</b> : null}
            </a>
          ))}
          <a href={`#/e/${equb.id}/members`} aria-current={tab === 'members' ? 'page' : undefined}>
            <NavIcon>{TABS[4].icon}</NavIcon>
            Members
            <Am>አባላት</Am>
          </a>
        </nav>
      )}
    </div>
  );
}
