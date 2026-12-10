// Browser notifications for in-app events while the app is open.
//
// This is the lightweight kind: it uses the Notification API directly, so it
// only fires while a tab is open (it can be in the background). True push when
// the app is fully closed needs a service worker push subscription, VAPID keys
// and a server to send them — a separate, deploy-time feature.

const PREF = 'equb-notify';

export type NotifyState = 'unsupported' | 'default' | 'granted' | 'denied';

export function notifySupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notifyState(): NotifyState {
  if (!notifySupported()) return 'unsupported';
  return Notification.permission as NotifyState;
}

/** The user's own on/off choice, kept apart from the browser permission. */
export function notifyOn(): boolean {
  if (!notifySupported()) return false;
  if (Notification.permission !== 'granted') return false;
  return localStorage.getItem(PREF) !== 'off';
}

export function setNotifyPref(on: boolean) {
  try {
    localStorage.setItem(PREF, on ? 'on' : 'off');
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event('equb-notify-change'));
}

/** Ask the browser for permission and turn the preference on if granted. */
export async function requestNotify(): Promise<NotifyState> {
  if (!notifySupported()) return 'unsupported';
  let perm = Notification.permission;
  if (perm === 'default') {
    try {
      perm = await Notification.requestPermission();
    } catch {
      /* some browsers reject the promise form; ignore */
    }
  }
  if (perm === 'granted') setNotifyPref(true);
  else window.dispatchEvent(new Event('equb-notify-change'));
  return perm as NotifyState;
}

/** Show one notification, if the user has them on. Deduped by tag. */
export function notify(title: string, body: string, tag?: string) {
  if (!notifyOn()) return;
  try {
    const n = new Notification(title, { body, tag, icon: '/favicon.svg', badge: '/favicon.svg' });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* construction can throw on some mobile browsers; ignore */
  }
}
