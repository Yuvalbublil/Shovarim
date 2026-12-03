import type { Voucher, VoucherType } from '../api/types.ts';
import { useI18n } from '../i18n/index.tsx';
import { daysUntil, formatDate, formatMoney } from '../lib/format.ts';
import { expiryState } from '../lib/vouchers.ts';

export const TYPE_COLORS = ['#0f766e', '#16a34a', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#ca8a04', '#475569'];

export function typeColor(t: VoucherType | undefined) {
  return (t && t.color) || '#64748b';
}

export function TypeDot({ type, className = '' }: { type: VoucherType | undefined; className?: string }) {
  return <span className={`inline-block size-3 shrink-0 rounded-full ${className}`} style={{ background: typeColor(type) }} />;
}

export function Money({ value, className = '' }: { value: number | null; className?: string }) {
  const { t, lang } = useI18n();
  if (value === null) return <span className={`text-slate-500 ${className}`}>{t('common.unknown')}</span>;
  return (
    <bdi dir="ltr" className={`tabular-nums ${className}`}>
      {formatMoney(value, lang)}
    </bdi>
  );
}

export function ExpiryBadge({ voucher, showOk = false }: { voucher: Voucher; showOk?: boolean }) {
  const { t } = useI18n();
  const state = expiryState(voucher);
  if (state === 'none') return null;
  if (state === 'expired') {
    return <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">{t('voucher.expired')}</span>;
  }
  if (state === 'soon') {
    const n = daysUntil(voucher.expiry);
    return (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
        {n === 0 ? t('voucher.expiresToday') : t('voucher.expiresIn', { n })}
      </span>
    );
  }
  if (!showOk) return null;
  return <span className="text-xs text-slate-500">{formatDate(voucher.expiry)}</span>;
}

/** Copies text, with a fallback for browsers without the async clipboard API. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
