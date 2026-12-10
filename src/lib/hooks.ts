import { useCallback, useEffect, useState } from 'react';
import type { EqubBundle } from '../../shared/model';
import { store } from '../store';

/** Hash routes: #/, #/join/CODE, #/e/<equbId>/<tab> */
export function useRoute() {
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  return parts;
}

export const go = (path: string) => {
  location.hash = path;
};

export function useBundle(equbId: string | undefined) {
  const [bundle, setBundle] = useState<EqubBundle | null>(() => (equbId ? store.cachedBundle?.(equbId) ?? null : null));
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!equbId) return;
    try {
      setBundle(await store.load(equbId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [equbId]);

  useEffect(() => {
    // Show the copy from this device's last visit straight away; the fresh one replaces it.
    setBundle(equbId ? store.cachedBundle?.(equbId) ?? null : null);
    void reload();
    if (!equbId) return;
    const stop = store.watch(equbId, () => void reload());
    // Subscriptions can miss an event (e.g. one sent while the socket is still
    // connecting), so cloud mode also re-reads on focus and every 15 seconds.
    if (store.mode !== 'cloud') return stop;
    const onVisible = () => document.visibilityState === 'visible' && void reload();
    const t = setInterval(onVisible, 15000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      stop();
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [equbId, reload]);

  return { bundle, error, reload };
}

/** Re-renders every second; for countdowns. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function useReducedMotion() {
  const [reduce, setReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduce(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduce;
}

/** Runs an async action, tracking busy state and a user-facing error. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}

/** false while the browser has no connection. */
export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);
  return online;
}

// An invite code being joined across a Google sign-in (which drops the URL's #/join/CODE).
const JOIN_KEY = 'equb-pending-join';
export function rememberJoin(code: string) {
  try {
    localStorage.setItem(JOIN_KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    // Private mode: the visitor can still type the code on Your equbs.
  }
}
/** The remembered code, if set in the last 30 minutes; cleared either way. */
export function takeRememberedJoin(): string | null {
  try {
    const raw = localStorage.getItem(JOIN_KEY);
    localStorage.removeItem(JOIN_KEY);
    const v = raw ? (JSON.parse(raw) as { code?: string; at?: number }) : null;
    return v?.code && v.at && Date.now() - v.at < 30 * 60_000 ? v.code : null;
  } catch {
    return null;
  }
}
