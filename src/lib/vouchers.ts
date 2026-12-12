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

/** When the voucher was bought: the purchase date the Gmail import writes in the notes ("נרכש 08/05/2025"),
 *  else when it was added to the wallet. ISO yyyy-mm-dd… so it compares as text. */
export function boughtAt(v: Pick<Voucher, 'notes' | 'created_at'>) {
  const m = /נרכש (\d{2})\/(\d{2})\/(\d{4})/.exec(v.notes || '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : v.created_at || '';
}

/**
 * The order inside a type: vouchers expiring within SOON_DAYS (or already expired) first, soonest first;
 * then the ones with an unknown balance, as a reminder to check them; then the least credit left first,
 * so the nearly used ones are spent before full ones. Same credit: the oldest first.
 */
export function compareVouchers(a: Voucher, b: Voucher, today?: string) {
  const urgent = (v: Voucher) => {
    const s = expiryState(v, today);
    return s === 'soon' || s === 'expired';
  };
  const ua = urgent(a);
  const ub = urgent(b);
  if (ua !== ub) return ua ? -1 : 1;
  if (ua && a.expiry !== b.expiry) return a.expiry < b.expiry ? -1 : 1;
  if ((a.balance === null) !== (b.balance === null)) return a.balance === null ? -1 : 1;
  if (a.balance !== null && b.balance !== null && a.balance !== b.balance) return a.balance - b.balance;
  const da = boughtAt(a);
  const db = boughtAt(b);
  return da === db ? 0 : da < db ? -1 : 1;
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
  const active = shown.filter((v) => !isInactive(v)).sort((a, b) => compareVouchers(a, b, opts.today));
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

/** Categorical colors for the balance chart, in fixed order (validated for color-blind separation). */
export const CHART_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const CHART_OTHER = '#94a3b8';

export interface BalancePart {
  typeId: string;
  type: VoucherType | undefined;
  total: number;
}

export interface BalanceSlice {
  /** The type's id, or '' for "Other" (the smaller types folded together). */
  typeId: string;
  type: VoucherType | undefined;
  total: number;
  /** Share of the parts this chart shows (0..1). */
  share: number;
  color: string;
  /** For "Other": the types folded into it, largest first. */
  rest: BalancePart[];
}

/** The types with money left, largest first: what the balance pie chart splits. */
export function balanceParts(sections: WalletSection[]): BalancePart[] {
  return sections
    .filter((s) => s.total > 0)
    .map((s) => ({ typeId: s.typeId, type: s.type, total: s.total }))
    .sort((a, b) => b.total - a.total);
}

/**
 * The pie chart's slices for some parts (largest first). At most `max` slices: past that, the smallest
 * parts fold into one "Other" slice, which the chart can open to show them as a pie of their own.
 */
export function balanceSlices(parts: BalancePart[], max = CHART_COLORS.length): BalanceSlice[] {
  const sorted = parts.filter((p) => p.total > 0).sort((a, b) => b.total - a.total);
  const sum = sorted.reduce((n, p) => n + p.total, 0);
  if (!sum) return [];
  const kept = sorted.length > max ? sorted.slice(0, max - 1) : sorted;
  const slices: BalanceSlice[] = kept.map((p, i) => ({ ...p, share: p.total / sum, color: CHART_COLORS[i]!, rest: [] }));
  if (kept.length < sorted.length) {
    const rest = sorted.slice(kept.length);
    const total = Math.round(rest.reduce((n, p) => n + p.total, 0) * 100) / 100;
    slices.push({ typeId: '', type: undefined, total, share: total / sum, color: CHART_OTHER, rest });
  }
  return slices;
}
