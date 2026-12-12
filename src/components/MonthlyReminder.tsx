import { useMemo } from 'react';
import { Link } from 'react-router';
import { useData } from '../api/hooks.ts';
import { useI18n } from '../i18n/index.tsx';
import { goalRows, showReminder } from '../lib/monthly.ts';
import { Forward } from './icons.tsx';

/** On the Wallet, in the last 7 days of the month: what is still to buy this month. */
export function MonthlyReminder() {
  const { t, lang } = useI18n();
  const data = useData();
  const rows = useMemo(() => goalRows(data.goals || [], data.monthly, data.types, lang), [data, lang]);
  if (!showReminder(data.monthly, rows)) return null;
  const daysLeft = data.monthly!.days_left;
  return (
    <Link
      to="/monthly"
      className="mb-3 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-amber-950 ring-1 ring-amber-200 active:bg-amber-100"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">
          {t('monthly.reminderTitle')} ·{' '}
          {daysLeft === 0 ? t('monthly.lastDay') : daysLeft === 1 ? t('monthly.oneDayLeft') : t('monthly.daysLeft', { n: daysLeft })}
        </span>
        <span className="block text-sm">
          {rows
            .filter((r) => !r.done)
            .map((r) => `${r.name} ${r.bought}/${r.count}`)
            .join(' · ')}
        </span>
      </span>
      <Forward className="shrink-0" />
    </Link>
  );
}
