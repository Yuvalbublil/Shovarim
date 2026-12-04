import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client.ts';
import { useSetBalance, useUseVoucher } from '../api/hooks.ts';
import type { Voucher } from '../api/types.ts';
import { errorMessage, useI18n } from '../i18n/index.tsx';
import { formatMoney, parseAmount, round2, todayIso } from '../lib/format.ts';
import { useToast } from './toast.tsx';
import { Button, Field, inputClass, Segmented, Sheet, Spinner } from './ui.tsx';

type Mode = 'use' | 'set';

/** "Amount used" subtracts from the balance; "Balance left" overrides it (e.g. after forgetting to log). */
export function UpdateBalanceSheet({
  voucher,
  open,
  onClose,
  initialMode,
  fromCheck = false,
}: {
  voucher: Voucher;
  open: boolean;
  onClose: () => void;
  initialMode?: Mode;
  /** Opened by "Check balance": the user comes back from the site and types the balance it showed. */
  fromCheck?: boolean;
}) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const unknown = voucher.balance === null;
  const [mode, setMode] = useState<Mode>(initialMode ?? (unknown ? 'set' : 'use'));
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const use = useUseVoucher();
  const set = useSetBalance();
  const pending = use.isPending || set.isPending;

  const value = parseAmount(amount);
  const newBalance =
    value === null || value < 0 ? null : mode === 'set' ? round2(value) : unknown ? null : round2((voucher.balance as number) - value);
  const exceeds = mode === 'use' && newBalance !== null && newBalance < 0;

  const reset = () => {
    setAmount('');
    setNote('');
    setError('');
    setDate(todayIso());
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (value === null || value < 0 || (mode === 'use' && value === 0)) {
      setError(t('errors.invalidField', { field: mode === 'use' ? t('update.amountUsed') : t('update.balanceLeft') }));
      return;
    }
    if (exceeds) return;
    try {
      if (mode === 'use') await use.mutateAsync({ id: voucher.id, amount: value, date, note });
      else await set.mutateAsync({ id: voucher.id, balance: value, date, note });
      toast(t('update.saved'));
      reset();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'exceeds_balance') {
        setError(t('update.exceeds', { amount: formatMoney(Number(err.details?.balance ?? 0), lang) }));
      } else setError(errorMessage(err, t));
    }
  };

  return (
    <Sheet open={open} title={t('update.title')} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <Segmented<Mode>
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError('');
          }}
          options={[
            { value: 'use', label: t('update.modeUse'), disabled: unknown },
            { value: 'set', label: t('update.modeSet') },
          ]}
        />
        {fromCheck ? (
          <p className="text-sm text-slate-600">{t('update.fromCheckHint')}</p>
        ) : (
          unknown && <p className="text-sm text-slate-600">{t('update.unknownHint')}</p>
        )}
        <Field label={mode === 'use' ? t('update.amountUsed') : t('update.balanceLeft')}>
          <div className="relative">
            <input
              className={`${inputClass} pe-10 text-2xl font-semibold`}
              inputMode="decimal"
              enterKeyHint="done"
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              aria-label={mode === 'use' ? t('update.amountUsed') : t('update.balanceLeft')}
            />
            <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xl text-slate-400">₪</span>
          </div>
        </Field>
        {newBalance !== null && (
          <p className={`text-base font-medium ${exceeds ? 'text-red-700' : 'text-teal-800'}`}>
            {exceeds
              ? t('update.exceeds', { amount: formatMoney(voucher.balance as number, lang) })
              : t('update.newBalance', { amount: formatMoney(newBalance, lang) })}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('update.date')}>
            <input type="date" className={inputClass} value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={`${t('update.note')} (${t('common.optional')})`}>
            <input className={inputClass} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={t('update.notePlaceholder')} />
          </Field>
        </div>
        {error && <p className="text-sm font-medium text-red-700" role="alert">{error}</p>}
        <Button type="submit" className="w-full" disabled={pending || exceeds}>
          {pending ? <Spinner /> : t('common.save')}
        </Button>
      </form>
    </Sheet>
  );
}
