import { useEffect, useRef, type ReactNode } from 'react';

export function Am({ children, block }: { children: ReactNode; block?: boolean }) {
  return (
    <span className={block ? 'am am-block' : 'am'} lang="am">
      {children}
    </span>
  );
}

export function Mark({ size = 22 }: { size?: number }) {
  // Four bright blocks, echoing the hackathon's own brand mark.
  return (
    <svg className="mark" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="1" y="1" width="10" height="10" rx="3" fill="var(--primary)" />
      <rect x="13" y="1" width="10" height="10" rx="3" fill="var(--accent-2, #FB7A3C)" />
      <rect x="1" y="13" width="10" height="10" rx="3" fill="var(--accent-3, #9B6DFF)" />
      <rect x="13" y="13" width="10" height="10" rx="3" fill="var(--ink)" />
    </svg>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'error' | 'ok' | 'warn'; children: ReactNode }) {
  return (
    <div className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    // Only Escape (cancel) and the Close button dismiss. The native "close" event
    // also fires when this component unmounts, so it must not call onClose.
    <dialog
      ref={ref}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-label={title}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="btn ghost small" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}

export function Field({ label, am, hint, children }: { label: string; am?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">
        {label} {am && <Am>{am}</Am>}
      </span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Avatar({ name, color, size = 34 }: { name: string; color?: string; size?: number }) {
  const ini = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  return (
    <span className="avatar" style={{ width: size, height: size, ['--who' as string]: color ?? 'var(--primary)' }} aria-hidden="true">
      {ini}
    </span>
  );
}
