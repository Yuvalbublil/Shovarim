import { useState, type FormEvent } from 'react';
import { useAddType, useDeleteType, useUpdateType } from '../api/hooks.ts';
import type { VoucherType } from '../api/types.ts';
import { errorMessage, useI18n } from '../i18n/index.tsx';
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
}: {
  open: boolean;
  onClose: () => void;
  type?: VoucherType;
  canDelete?: boolean;
  onSaved?: (t: VoucherType) => void;
}) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [nameHe, setNameHe] = useState(type?.name_he || '');
  const [nameEn, setNameEn] = useState(type?.name_en || '');
  const [url, setUrl] = useState(type?.balance_url || '');
  const [perVoucher, setPerVoucher] = useState(type?.url_per_voucher || false);
  const [color, setColor] = useState(type?.color || TYPE_COLORS[Math.floor(Math.random() * TYPE_COLORS.length)]);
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
    const fields = { name_he: nameHe.trim(), name_en: nameEn.trim(), balance_url: fixedUrl, url_per_voucher: perVoucher, color };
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
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">{t('types.color')}</span>
          <div className="flex flex-wrap gap-2">
            {TYPE_COLORS.map((c) => (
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
