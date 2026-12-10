// Ethiopian (Ge'ez) calendar <-> Gregorian, via Julian Day Numbers.
// 13 months: twelve of 30 days and Pagume of 5 (6 in a leap year, when year % 4 === 3).

const ETHIOPIC_EPOCH = 1723856; // JDN offset used by the standard conversion

export const ET_MONTHS = [
  { en: 'Meskerem', am: 'መስከረም', short: 'መስ' },
  { en: 'Tikimt', am: 'ጥቅምት', short: 'ጥቅ' },
  { en: 'Hidar', am: 'ኅዳር', short: 'ኅዳ' },
  { en: 'Tahsas', am: 'ታኅሣሥ', short: 'ታኅ' },
  { en: 'Tir', am: 'ጥር', short: 'ጥር' },
  { en: 'Yekatit', am: 'የካቲት', short: 'የካ' },
  { en: 'Megabit', am: 'መጋቢት', short: 'መጋ' },
  { en: 'Miazia', am: 'ሚያዝያ', short: 'ሚያ' },
  { en: 'Ginbot', am: 'ግንቦት', short: 'ግን' },
  { en: 'Sene', am: 'ሰኔ', short: 'ሰኔ' },
  { en: 'Hamle', am: 'ሐምሌ', short: 'ሐም' },
  { en: 'Nehase', am: 'ነሐሴ', short: 'ነሐ' },
  { en: 'Pagume', am: 'ጳጉሜ', short: 'ጳጉ' },
] as const;

export interface EthDate {
  year: number;
  month: number; // 1..13
  day: number; // 1..30
}

function gregorianToJdn(y: number, m: number, d: number): number {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}

function jdnToGregorian(jdn: number): { y: number; m: number; d: number } {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return {
    d: e - Math.floor((153 * m + 2) / 5) + 1,
    m: m + 3 - 12 * Math.floor(m / 10),
    y: 100 * b + d - 4800 + Math.floor(m / 10),
  };
}

export function ethiopianToJdn({ year, month, day }: EthDate): number {
  return ETHIOPIC_EPOCH + 365 + 365 * (year - 1) + Math.floor(year / 4) + 30 * month + day - 31;
}

export function jdnToEthiopian(jdn: number): EthDate {
  const r = (jdn - ETHIOPIC_EPOCH) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  return {
    year: 4 * Math.floor((jdn - ETHIOPIC_EPOCH) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460),
    month: Math.floor(n / 30) + 1,
    day: (n % 30) + 1,
  };
}

/** `iso` is a calendar date, "YYYY-MM-DD". */
export function toEthiopian(iso: string): EthDate {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return jdnToEthiopian(gregorianToJdn(y, m, d));
}

export function fromEthiopian(date: EthDate): string {
  const { y, m, d } = jdnToGregorian(ethiopianToJdn(date));
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function formatEthiopian(iso: string, lang: 'en' | 'am' = 'en'): string {
  const e = toEthiopian(iso);
  const month = ET_MONTHS[e.month - 1];
  return lang === 'am' ? `${month.am} ${e.day} ፣ ${e.year}` : `${month.en} ${e.day}, ${e.year}`;
}

export function formatGregorian(iso: string, withWeekday = false): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(withWeekday ? { weekday: 'long' } : {}),
  });
}

/**
 * Ethiopian clock time: the day starts at 6 am, so 6:00 pm is "12 o'clock in the evening".
 * Returns e.g. "12 ሰዓት ማታ" for 18:00.
 */
export function ethiopianClock(hour24: number): string {
  const h = ((hour24 - 6 + 24) % 12) || 12;
  const part = hour24 >= 6 && hour24 < 12 ? 'ጠዋት' : hour24 >= 12 && hour24 < 18 ? 'ከሰዓት' : hour24 >= 18 && hour24 < 24 ? 'ማታ' : 'ሌሊት';
  return `${part} ${h} ሰዓት`;
}
