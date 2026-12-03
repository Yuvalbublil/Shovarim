import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiError } from '../api/client.ts';
import { useAddVoucher, useData, useUpdateVoucher } from '../api/hooks.ts';
import type { VoucherInput, VoucherType } from '../api/types.ts';
import { BarcodeScanner } from '../components/BarcodeScanner.tsx';
import { ScanIcon } from '../components/icons.tsx';
import { PageHeader } from '../components/Layout.tsx';
import { useToast } from '../components/toast.tsx';
import { TypeFormSheet } from '../components/TypeFormSheet.tsx';
import { Button, Field, inputClass, Spinner } from '../components/ui.tsx';
import { Money } from '../components/voucher-bits.tsx';
import { errorMessage, useI18n } from '../i18n/index.tsx';
import { hostOf, parseAmount } from '../lib/format.ts';
import { typeName } from '../lib/vouchers.ts';

const NEW_TYPE = '__new__';

export function VoucherForm({ mode }: { mode: 'new' | 'edit' }) {
  const { t, lang } = useI18n();
  const data = useData();
  const toast = useToast();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const existing = mode === 'edit' ? data.vouchers.find((v) => v.id === id) : undefined;

  const [typeId, setTypeId] = useState(existing?.type_id || params.get('type') || '');
  const [code, setCode] = useState(existing?.code || '');
  const [pin, setPin] = useState(existing?.pin || '');
  // A new voucher starts with its type's default amount; picking another type swaps it while untouched.
  const defaultOf = (ty: VoucherType | undefined) => (ty?.default_amount != null ? String(ty.default_amount) : '');
  const initialBalance = existing ? '' : defaultOf(data.types.find((ty) => ty.id === params.get('type')));
  const [balance, setBalance] = useState(initialBalance);
  const [autoBalance, setAutoBalance] = useState(initialBalance);
  const [original, setOriginal] = useState(existing?.original_amount != null ? String(existing.original_amount) : '');
  const [expiry, setExpiry] = useState(existing?.expiry || '');
  const [link, setLink] = useState(existing?.link || '');
  const [notes, setNotes] = useState(existing?.notes || '');
  const [groupId, setGroupId] = useState(existing?.group_id || data.me.groups[0] || '');
  const [source, setSource] = useState<'manual' | 'scan'>('manual');
  // The symbology the code was scanned in, so the register screen can show the same kind of barcode.
  const [barcodeFormat, setBarcodeFormat] = useState(existing?.barcode_format || '');
  const [scanning, setScanning] = useState(false);
  const [addingType, setAddingType] = useState(false);
  const [error, setError] = useState('');
  const add = useAddVoucher();
  const update = useUpdateVoucher();
  const pending = add.isPending || update.isPending;

  const types = useMemo(
    () =>
      data.types
        .filter((ty) => !ty.deleted || ty.id === existing?.type_id)
        .sort((a, b) => typeName(a, lang).localeCompare(typeName(b, lang), lang)),
    [data.types, existing?.type_id, lang],
  );
  const type = data.types.find((ty) => ty.id === typeId);
  const chooseType = (ty: VoucherType | undefined) => {
    setTypeId(ty?.id || '');
    if (existing || (balance.trim() && balance !== autoBalance)) return;
    setBalance(defaultOf(ty));
    setAutoBalance(defaultOf(ty));
  };

  if (mode === 'edit' && !existing) {
    return (
      <>
        <PageHeader title={t('form.editTitle')} back />
        <p className="py-10 text-center text-slate-600">{t('voucher.notFound')}</p>
      </>
    );
  }

  const onScanned = (value: string, format: string) => {
    setScanning(false);
    if (/^https?:\/\//i.test(value)) {
      // QR codes on digital vouchers (e.g. Buyme) are often a link to the voucher page.
      setLink(value);
      toast(t('form.scannedLink'));
    } else {
      setCode(value);
      setSource('scan');
      setBarcodeFormat(format);
    }
  };

  const save = async (allowDuplicate = false) => {
    setError('');
    if (!typeId) return setError(t('errors.invalidField', { field: t('form.type') }));
    if (!code.trim()) return setError(t('errors.invalidField', { field: t('voucher.code') }));
    const bal = parseAmount(balance);
    const orig = parseAmount(original);
    if ((balance.trim() && bal === null) || (bal !== null && bal < 0)) {
      return setError(t('errors.invalidField', { field: t('voucher.balance') }));
    }
    if ((original.trim() && orig === null) || (orig !== null && orig < 0)) {
      return setError(t('errors.invalidField', { field: t('form.originalAmount') }));
    }
    let fixedLink = link.trim();
    if (fixedLink && !/^https?:\/\//i.test(fixedLink)) fixedLink = `https://${fixedLink}`;
    const fields: VoucherInput = {
      type_id: typeId,
      code: code.trim(),
      pin: pin.trim(),
      original_amount: orig,
      expiry,
      link: fixedLink,
      notes: notes.trim(),
      group_id: groupId,
      barcode_format: barcodeFormat,
    };
    try {
      if (existing) {
        await update.mutateAsync({ id: existing.id, patch: { ...fields, allowDuplicate } });
        toast(t('form.saved'));
        navigate(-1);
      } else {
        const res = await add.mutateAsync({ ...fields, balance: bal, source, allowDuplicate });
        toast(t('form.saved'));
        navigate(`/v/${res.voucher!.id}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'duplicate' && !allowDuplicate) {
        if (window.confirm(t('form.duplicateConfirm'))) return save(true);
        return;
      }
      setError(errorMessage(err, t));
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save();
  };

  const linkHint = type?.url_per_voucher
    ? t('form.linkPerVoucher', { type: typeName(type, lang) })
    : type?.balance_url
      ? t('form.linkDefault', { host: hostOf(type.balance_url) })
      : undefined;

  return (
    <>
      <PageHeader title={existing ? t('form.editTitle') : t('form.newTitle')} back />
      <form noValidate onSubmit={submit} className="space-y-4">
        <Field label={t('form.type')}>
          <select
            className={inputClass}
            value={typeId}
            onChange={(e) =>
              e.target.value === NEW_TYPE ? setAddingType(true) : chooseType(data.types.find((ty) => ty.id === e.target.value))
            }
          >
            <option value="" disabled>
              {t('form.chooseType')}
            </option>
            {types.map((ty) => (
              <option key={ty.id} value={ty.id}>
                {typeName(ty, lang)}
              </option>
            ))}
            <option value={NEW_TYPE}>{t('form.newType')}</option>
          </select>
        </Field>

        <Field label={t('voucher.code')}>
          <div className="flex gap-2">
            <input
              className={`${inputClass} font-mono`}
              dir="ltr"
              value={code}
              maxLength={200}
              autoComplete="off"
              onChange={(e) => {
                setCode(e.target.value);
                setSource('manual');
              }}
            />
            <Button variant="secondary" className="shrink-0" onClick={() => setScanning(true)}>
              <ScanIcon /> {t('form.scan')}
            </Button>
          </div>
        </Field>

        {existing ? (
          <div className="rounded-xl bg-white p-3 text-sm ring-1 ring-slate-200">
            <span className="text-slate-500">{t('voucher.balance')}: </span>
            <Money value={existing.balance} className="font-semibold" />
            <p className="mt-1 text-slate-500">{t('form.balanceEditHint')}</p>
          </div>
        ) : (
          <Field label={t('voucher.balance')} hint={t('form.balanceHint')}>
            <input className={inputClass} dir="ltr" inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="₪" />
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('voucher.expiry')} hint={t('common.optional')}>
            <input type="date" className={inputClass} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </Field>
          <Field label={t('form.originalAmount')} hint={t('common.optional')}>
            <input className={inputClass} dir="ltr" inputMode="decimal" value={original} onChange={(e) => setOriginal(e.target.value)} placeholder="₪" />
          </Field>
        </div>

        <Field label={`${t('voucher.pin')} (${t('common.optional')})`}>
          <input className={`${inputClass} font-mono`} dir="ltr" value={pin} maxLength={50} autoComplete="off" onChange={(e) => setPin(e.target.value)} />
        </Field>

        <Field label={t('voucher.link')} hint={linkHint || t('common.optional')}>
          <input className={inputClass} dir="ltr" type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
        </Field>

        {data.groups.length > 1 && (
          <Field label={t('voucher.group')}>
            <select className={inputClass} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              {data.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label={`${t('voucher.notes')} (${t('common.optional')})`}>
          <textarea className={`${inputClass} min-h-20 py-2`} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
        </Field>

        {error && (
          <p className="text-sm font-medium text-red-700" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? <Spinner /> : t('common.save')}
        </Button>
      </form>

      {scanning && <BarcodeScanner onDetected={onScanned} onClose={() => setScanning(false)} />}
      {addingType && (
        <TypeFormSheet
          open
          onClose={() => setAddingType(false)}
          onSaved={chooseType}
        />
      )}
    </>
  );
}
