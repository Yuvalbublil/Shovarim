import type { Lang } from '../i18n/index.tsx';

/** Today's date on this device as yyyy-mm-dd. */
export function todayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function utcDay(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Whole days from today until `iso` (negative when in the past). */
export function daysUntil(iso: string, today = todayIso()) {
  return Math.round((utcDay(iso) - utcDay(today)) / 86_400_000);
}

/** 2029-01-01 -> 01/01/2029 (the Israeli order, in both languages). */
export function formatDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || '';
}

export function formatMoney(n: number, lang: Lang) {
  return (
    new Intl.NumberFormat(lang === 'he' ? 'he-IL' : 'en-IL', {
      style: 'currency',
      currency: 'ILS',
      minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
      maximumFractionDigits: 2,
    })
      .format(n)
      // Hebrew formatting adds invisible direction marks; amounts are shown in an LTR box anyway,
      // and the marks would push a leading minus sign to the wrong side.
      .replace(/[‎‏؜]/g, '')
  );
}

/** Accepts "12.5" or "12,5"; returns null when empty or not a number. */
export function parseAmount(s: string): number | null {
  const t = s.replace(',', '.').trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
