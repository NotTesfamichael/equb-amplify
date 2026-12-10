import type { CSSProperties, ReactNode } from 'react';

/**
 * Loading placeholders shaped like the real page, so content lands where the
 * eye already is. One shimmer, from tokens, so it works in light and dark.
 */
export function Sk({ w = '100%', h = 14, r, style, className = '' }: { w?: number | string; h?: number | string; r?: number; style?: CSSProperties; className?: string }) {
  return <span className={`sk ${className}`} aria-hidden="true" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

function Lines({ n = 3, last = '60%' }: { n?: number; last?: string }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <Sk key={i} w={i === n - 1 ? last : '100%'} />
      ))}
    </>
  );
}

function Head() {
  return (
    <header className="page-head sk-head">
      <Sk w={220} h={34} r={10} />
      <Sk w={140} h={14} />
    </header>
  );
}

function Panel({ lines = 3, children }: { lines?: number; children?: ReactNode }) {
  return (
    <section className="panel sk-panel">
      <Sk w={160} h={20} r={8} />
      {children ?? <Lines n={lines} />}
    </section>
  );
}

/** An equb's tab while its data loads. */
export function EqubSkeleton({ tab }: { tab: string }) {
  if (tab === 'home') {
    return (
      <div className="page home" aria-busy="true" aria-label="Loading">
        <div className="home-split">
          <div className="home-col">
            <section className="hero-card sk-hero">
              <Sk w={90} h={22} r={20} />
              <Sk w="55%" h={30} r={10} />
              <Sk w="35%" h={14} />
              <Sk w="45%" h={52} r={12} />
              <div className="sk-meter">
                {Array.from({ length: 8 }, (_, i) => (
                  <Sk key={i} h={10} r={6} />
                ))}
              </div>
            </section>
            <Panel lines={3} />
            <Panel lines={4} />
          </div>
          <div className="board-col">
            <Panel lines={6} />
          </div>
        </div>
      </div>
    );
  }
  if (tab === 'ledger' || tab === 'members') {
    return (
      <div className="page" aria-busy="true" aria-label="Loading">
        <Head />
        {tab === 'ledger' && (
          <div className="stat-row">
            {[0, 1, 2].map((i) => (
              <div className="stat sk-stat" key={i}>
                <Sk w="50%" h={12} />
                <Sk w="70%" h={26} r={8} />
              </div>
            ))}
          </div>
        )}
        <section className="panel sk-panel">
          {Array.from({ length: 7 }, (_, i) => (
            <div className="sk-row" key={i}>
              <Sk w={36} h={36} r={18} />
              <Sk w="40%" />
              <Sk w={80} h={22} r={20} style={{ marginLeft: 'auto' }} />
            </div>
          ))}
        </section>
      </div>
    );
  }
  return (
    <div className="page" aria-busy="true" aria-label="Loading">
      <Head />
      <Panel lines={4} />
      <Panel lines={3} />
    </div>
  );
}

/** "Your equbs" before the first list arrives. */
export function EqubCardsSkeleton() {
  return (
    <ul className="equb-cards" aria-busy="true" aria-label="Loading your equbs">
      {[0, 1].map((i) => (
        <li key={i}>
          <div className="equb-card sk-card">
            <Sk w="70%" h={20} r={8} />
            <Sk w="45%" />
            <Sk w={80} h={24} r={20} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The public draw proof page while the proof loads. */
export function ProofSkeleton() {
  return (
    <div className="sk-proof" aria-busy="true" aria-label="Loading">
      <Sk w="70%" h={40} r={10} />
      <Sk w="40%" h={16} />
      <Lines n={2} last="80%" />
      <section className="panel sk-panel">
        <Lines n={5} />
      </section>
    </div>
  );
}
