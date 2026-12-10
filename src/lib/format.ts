import { formatEthiopian, formatGregorian } from '../../shared/ethiopian';
import type { Frequency, PayMethod } from '../../shared/model';

export const birr = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export const FREQ: Record<Frequency, { en: string; am: string }> = {
  weekly: { en: 'weekly', am: 'በየሳምንቱ' },
  biweekly: { en: 'every two weeks', am: 'በየሁለት ሳምንቱ' },
  monthly: { en: 'monthly', am: 'በየወሩ' },
};

export const METHOD: Record<PayMethod, string> = {
  telebirr: 'Telebirr',
  cbe: 'CBE',
  cash: 'Cash',
  other: 'Other bank',
};

export const ethDate = (iso: string) => formatEthiopian(iso);
export const ethDateAm = (iso: string) => formatEthiopian(iso, 'am');
export const gregDate = (iso: string, weekday = false) => formatGregorian(iso, weekday);

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Local Date for the draw: the due date at the equb's draw hour. */
export function drawTime(dueDate: string, hour: number) {
  const [y, m, d] = dueDate.split('-').map(Number);
  return new Date(y, m - 1, d, hour, 0, 0);
}

export function hourLabel(h: number) {
  const ampm = h < 12 ? 'am' : 'pm';
  return `${h % 12 || 12}:00 ${ampm}`;
}

export function shortHex(h: string) {
  return h ? `${h.slice(0, 4)}…${h.slice(-4)}` : '';
}
