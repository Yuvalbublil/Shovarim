import type { Lang } from '../i18n/index.tsx';
import type { Voucher, VoucherType } from '../api/types.ts';
import { daysUntil } from './format.ts';

export const SOON_DAYS = 30;

export type ExpiryState = 'none' | 'ok' | 'soon' | 'expired';

export function expiryState(v: Pick<Voucher, 'expiry'>, today?: string): ExpiryState {
  if (!v.expiry || !/^\d{4}-\d{2}-\d{2}$/.test(v.expiry)) return 'none';
  const d = daysUntil(v.expiry, today);
  if (d < 0) return 'expired';
  return d <= SOON_DAYS ? 'soon' : 'ok';
}

export function typeName(t: VoucherType | undefined, lang: Lang) {
  if (!t) return '?';
  return (lang === 'he' ? t.name_he || t.name_en : t.name_en || t.name_he) || '?';
}

/** The voucher's own link wins over the type's balance-check page. */
export function voucherLink(v: Voucher, t: VoucherType | undefined) {
  return v.link || (t && t.balance_url) || '';
}

/** Used up (balance 0) and archived vouchers are tucked away at the bottom of the wallet. */
export function isInactive(v: Voucher) {
  return v.status === 'archived' || v.balance === 0;
}

const digits = (s: string) => s.replace(/[\s-]/g, '').toLowerCase();

export function matchesSearch(v: Voucher, t: VoucherType | undefined, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (digits(q) && digits(v.code).includes(digits(q))) return true;
  return [t?.name_he, t?.name_en, v.notes].some((s) => (s || '').toLowerCase().includes(q));
}

export function compareVouchers(a: Voucher, b: Voucher) {
  // Soonest expiry first (no expiry last), then the larger balance.
  if (a.expiry !== b.expiry) {
    if (!a.expiry) return 1;
    if (!b.expiry) return -1;
    return a.expiry < b.expiry ? -1 : 1;
  }
  return (b.balance ?? -1) - (a.balance ?? -1);
}

export interface WalletSection {
  type: VoucherType | undefined;
  typeId: string;
  vouchers: Voucher[];
  total: number;
  unknown: number;
}

export interface Wallet {
  sections: WalletSection[];
  inactive: Voucher[];
  total: number;
  activeCount: number;
  unknownCount: number;
  soonCount: number;
}

export function buildWallet(
  vouchers: Voucher[],
  types: VoucherType[],
  opts: { query?: string; groupId?: string; today?: string } = {},
): Wallet {
  const typeById = new Map(types.map((t) => [t.id, t]));
  const shown = vouchers.filter(
    (v) =>
      v.status !== 'deleted' &&
      (!opts.groupId || v.group_id === opts.groupId) &&
      matchesSearch(v, typeById.get(v.type_id), opts.query || ''),
  );
  const active = shown.filter((v) => !isInactive(v)).sort(compareVouchers);
  const byType = new Map<string, WalletSection>();
  for (const v of active) {
    let s = byType.get(v.type_id);
    if (!s) {
      s = { type: typeById.get(v.type_id), typeId: v.type_id, vouchers: [], total: 0, unknown: 0 };
      byType.set(v.type_id, s);
    }
    s.vouchers.push(v);
    if (v.balance === null) s.unknown++;
    else s.total += v.balance;
  }
  const sections = [...byType.values()].sort((a, b) => b.total - a.total || b.vouchers.length - a.vouchers.length);
  sections.forEach((s) => (s.total = Math.round(s.total * 100) / 100));
  return {
    sections,
    inactive: shown.filter(isInactive).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)),
    total: Math.round(sections.reduce((n, s) => n + s.total, 0) * 100) / 100,
    activeCount: active.length,
    unknownCount: active.filter((v) => v.balance === null).length,
    soonCount: active.filter((v) => expiryState(v, opts.today) === 'soon').length,
  };
}
