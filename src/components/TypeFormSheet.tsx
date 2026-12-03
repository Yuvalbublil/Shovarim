import { useState, type FormEvent } from 'react';
import { useAddType, useDeleteType, useUpdateType } from '../api/hooks.ts';
import type { TypeInput, VoucherType } from '../api/types.ts';
import { errorMessage, useI18n } from '../i18n/index.tsx';
import { parseAmount } from '../lib/format.ts';
import { Trash } from './icons.tsx';
import { useToast } from './toast.tsx';
import { Button, Field, inputClass, Sheet, Spinner } from './ui.tsx';
import { TYPE_COLORS } from './voucher-bits.tsx';

/** Add a voucher type (anyone) or edit/delete one (admins). */
export function TypeFormSheet({
  open,
  onClose,
  type,
  canDelete,
  onSaved,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  type?: VoucherType;
  canDelete?: boolean;
  onSaved?: (t: VoucherType) => void;
  /** Prefill for a new type (e.g. from an email suggestion). */
  initial?: TypeInput;
}) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const src = type || initial;
  const [nameHe, setNameHe] = useState(src?.name_he || '');
  const [nameEn, setNameEn] = useState(src?.name_en || '');
  const [defaultAmount, setDefaultAmount] = useState(src?.default_amount != null ? String(src.default_amount) : '');
  const [defaultExpiry, setDefaultExpiry] = useState(src?.default_expiry || '');
  const [emailMatch, setEmailMatch] = useState(src?.email_match || '');
  const [url, setUrl] = useState(type?.balance_url || '');
  const [perVoucher, setPerVoucher] = useState(type?.url_per_voucher || false);
  const [color, setColor] = useState(src?.color || TYPE_COLORS[Math.floor(Math.random() * TYPE_COLORS.length)]);
  // A color from elsewhere (a built-in Hever type) stays pickable next to the usual ones.
  const [swatches] = useState(() => (TYPE_COLORS.includes(color) ? TYPE_COLORS : [color, ...TYPE_COLORS]));
  const [error, setError] = useState('');
  const add = useAddType();
  const update = useUpdateType();
  const del = useDeleteType();
  const pending = add.isPending || update.isPending || del.isPending;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!nameHe.trim() && !nameEn.trim()) return setError(t('types.nameRequired'));
    let fixedUrl = url.trim();
    if (fixedUrl && !/^https?:\/\//i.test(fixedUrl)) fixedUrl = `https://${fixedUrl}`;
    const amount = parseAmount(defaultAmount);
    if ((defaultAmount.trim() && amount === null) || (amount !== null && amount < 0)) {
      return setError(t('errors.invalidField', { field: t('types.defaultAmount') }));
    }
    const fields: TypeInput = {
      name_he: nameHe.trim(),
      name_en: nameEn.trim(),
      balance_url: fixedUrl,
      url_per_voucher: perVoucher,
      color,
      default_amount: amount,
      default_expiry: defaultExpiry,
      email_match: emailMatch.trim(),
    };
    try {
      const res = type ? await update.mutateAsync({ id: type.id, patch: fields }) : await add.mutateAsync(fields);
      toast(t('form.saved'));
      if (res.type) onSaved?.(res.type);
      onClose();
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  const remove = async () => {
    if (!type || !window.confirm(t('types.deleteConfirm'))) return;
    try {
      await del.mutateAsync({ id: type.id });
      onClose();
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  const nameFields = [
    <Field key="he" label={t('types.nameHe')}>
      <input className={inputClass} dir="rtl" value={nameHe} maxLength={80} onChange={(e) => setNameHe(e.target.value)} placeholder="קרפור" />
    </Field>,
    <Field key="en" label={t('types.nameEn')}>
      <input className={inputClass} dir="ltr" value={nameEn} maxLength={80} onChange={(e) => setNameEn(e.target.value)} placeholder="Carrefour" />
    </Field>,
  ];

  return (
    <Sheet open={open} title={type ? t('types.editTitle') : t('types.newTitle')} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        {lang === 'he' ? nameFields : nameFields.reverse()}
        <Field label={t('types.balanceUrl')} hint={t('types.balanceUrlHint')}>
          <input
            className={inputClass}
            dir="ltr"
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://"
          />
        </Field>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-5 accent-teal-700" checked={perVoucher} onChange={(e) => setPerVoucher(e.target.checked)} />
          <span>{t('types.perVoucher')}</span>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('types.defaultAmount')}>
            <input
              className={inputClass}
              dir="ltr"
              inputMode="decimal"
              value={defaultAmount}
              onChange={(e) => setDefaultAmount(e.target.value)}
              placeholder="₪"
            />
          </Field>
          <Field label={t('types.defaultExpiry')}>
            <input type="date" className={inputClass} value={defaultExpiry} onChange={(e) => setDefaultExpiry(e.target.value)} />
          </Field>
        </div>
        <p className="-mt-2 text-xs text-slate-500">{t('types.defaultsHint')}</p>
        <Field label={t('types.emailMatch')} hint={t('types.emailMatchHint')}>
          <input className={inputClass} value={emailMatch} maxLength={300} onChange={(e) => setEmailMatch(e.target.value)} placeholder="GOOD PHARM, גוד פארם" />
        </Field>
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">{t('types.color')}</span>
          <div className="flex flex-wrap gap-2">
            {swatches.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={c === color}
                onClick={() => setColor(c)}
                className={`size-9 rounded-full ${c === color ? 'ring-4 ring-offset-2 ring-slate-400' : ''}`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
        {error && <p className="text-sm font-medium text-red-700" role="alert">{error}</p>}
        <Button type="submit" className="w-full" disabled={pending}>
          {add.isPending || update.isPending ? <Spinner /> : t('common.save')}
        </Button>
        {type && canDelete && (
          <Button variant="danger" className="w-full" onClick={remove} disabled={pending}>
            {del.isPending ? <Spinner /> : <Trash />} {t('common.delete')}
          </Button>
        )}
      </form>
    </Sheet>
  );
}
