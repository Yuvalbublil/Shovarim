import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useArchiveVoucher, useData, useDeleteVoucher } from '../api/hooks.ts';
import type { HistoryEntry } from '../api/types.ts';
import { PageHeader } from '../components/Layout.tsx';
import { ArchiveIcon, BarcodeIcon, Copy, External, Eye, Pencil, Trash } from '../components/icons.tsx';
import { useToast } from '../components/toast.tsx';
import { Button, Card, IconButton, Ltr, Spinner } from '../components/ui.tsx';
import { UpdateBalanceSheet } from '../components/UpdateBalanceSheet.tsx';
import { copyText, ExpiryBadge, Money, typeColor } from '../components/voucher-bits.tsx';
import { errorMessage, useI18n } from '../i18n/index.tsx';
import { formatDate, formatMoney } from '../lib/format.ts';
import { typeName, voucherLink } from '../lib/vouchers.ts';

// Loaded when first opened (with the barcode writer), so the wallet itself stays small.
const RegisterView = lazy(() => import('../components/RegisterView.tsx').then((m) => ({ default: m.RegisterView })));

function HistoryRow({ h, memberName }: { h: HistoryEntry; memberName: string }) {
  const { t, lang } = useI18n();
  const money = h.kind === 'use' || h.kind === 'set_balance' || h.kind === 'create';
  return (
    <li className="flex items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="font-medium">{t(`history.${h.kind}`)}</div>
        <div className="text-xs text-slate-500">
          {formatDate(h.date)}
          {memberName && ` · ${t('voucher.byMember', { name: memberName })}`}
        </div>
        {h.note && <div className="mt-0.5 text-sm text-slate-700">{h.note}</div>}
      </div>
      {money && (
        <div className="shrink-0 text-end">
          {h.amount !== null && h.kind !== 'create' && (
            <Ltr className={`block font-semibold tabular-nums ${h.amount < 0 ? 'text-red-700' : 'text-teal-700'}`}>
              {h.amount > 0 ? '+' : h.amount < 0 ? '−' : ''}
              {formatMoney(Math.abs(h.amount), lang)}
            </Ltr>
          )}
          {h.balance_after !== null && (
            <span className="text-xs text-slate-500">{t('history.balanceAfter', { amount: formatMoney(h.balance_after, lang) })}</span>
          )}
        </div>
      )}
    </li>
  );
}

export function VoucherDetail() {
  const { id = '' } = useParams();
  const { t, lang } = useI18n();
  const data = useData();
  const toast = useToast();
  const navigate = useNavigate();
  const [updating, setUpdating] = useState<null | 'update' | 'check'>(null);
  const [showPin, setShowPin] = useState(false);
  const [atRegister, setAtRegister] = useState(false);
  const archive = useArchiveVoucher();
  const del = useDeleteVoucher();

  const v = data.vouchers.find((x) => x.id === id);
  const type = v && data.types.find((x) => x.id === v.type_id);
  const history = useMemo(
    () => data.history.filter((h) => h.voucher_id === id).sort((a, b) => (a.date + a.at < b.date + b.at ? 1 : -1)),
    [data.history, id],
  );
  const names = useMemo(() => new Map(data.members.map((m) => [m.id, m.name])), [data.members]);

  if (!v) {
    return (
      <>
        <PageHeader title="" back />
        <p className="py-10 text-center text-slate-600">{t('voucher.notFound')}</p>
      </>
    );
  }

  const link = voucherLink(v, type);
  const closeRegister = () => setAtRegister(false);
  const group = data.groups.find((g) => g.id === v.group_id);

  const copy = async (text: string) => {
    if (await copyText(text)) toast(t('common.copied'));
  };

  const checkBalance = async () => {
    // Copy first: most balance pages ask for the card number.
    const copied = await copyText(v.code);
    window.open(link, '_blank', 'noopener,noreferrer');
    if (copied) toast(t('voucher.checkBalanceHint'));
    // When they come back from the site, the box for the balance it showed is ready.
    setUpdating('check');
  };

  const run = async (fn: () => Promise<unknown>, done?: () => void) => {
    try {
      await fn();
      done?.();
    } catch (err) {
      toast(errorMessage(err, t), 'error');
    }
  };

  return (
    <>
      <PageHeader
        title={typeName(type, lang)}
        back
        actions={
          <Link to={`/v/${v.id}/edit`} aria-label={t('common.edit')} title={t('common.edit')} className="inline-flex size-11 items-center justify-center rounded-full text-xl text-slate-700 active:bg-slate-200">
            <Pencil />
          </Link>
        }
      />

      <Card className="overflow-hidden p-0">
        <div className="h-2" style={{ background: typeColor(type) }} />
        <div className="space-y-4 p-4">
          <div>
            <div className="text-sm text-slate-500">{t('voucher.code')}</div>
            <div className="flex items-center gap-2">
              <Ltr className="min-w-0 flex-1 font-mono text-2xl font-semibold tracking-wide break-all select-all">{v.code}</Ltr>
              <IconButton label={t('common.copy')} onClick={() => copy(v.code)}>
                <Copy />
              </IconButton>
            </div>
          </div>

          {v.pin && (
            <div>
              <div className="text-sm text-slate-500">{t('voucher.pin')}</div>
              <div className="flex items-center gap-2">
                <Ltr className="flex-1 font-mono text-lg">{showPin ? v.pin : '•'.repeat(Math.min(v.pin.length, 8))}</Ltr>
                <IconButton label={showPin ? t('voucher.hide') : t('voucher.show')} onClick={() => setShowPin((x) => !x)}>
                  <Eye />
                </IconButton>
                <IconButton label={t('common.copy')} onClick={() => copy(v.pin)}>
                  <Copy />
                </IconButton>
              </div>
            </div>
          )}

          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="text-sm text-slate-500">{t('voucher.balance')}</div>
              {v.balance === null ? (
                <div className="text-xl font-semibold text-slate-600">{t('voucher.unknownBalance')}</div>
              ) : (
                <Money value={v.balance} className="text-4xl font-bold" />
              )}
              {v.original_amount !== null && v.balance !== null && v.original_amount !== v.balance && (
                <div className="text-sm text-slate-500">{t('voucher.of', { amount: formatMoney(v.original_amount, lang) })}</div>
              )}
            </div>
            <div className="text-end">
              <div className="text-sm text-slate-500">{t('voucher.expiry')}</div>
              <div className="font-medium">{v.expiry ? formatDate(v.expiry) : t('voucher.noExpiry')}</div>
              <ExpiryBadge voucher={v} />
            </div>
          </div>

          {(data.groups.length > 1 || v.status === 'archived' || v.balance === 0) && (
            <div className="flex flex-wrap gap-2 text-sm">
              {data.groups.length > 1 && group && <span className="rounded-full bg-slate-100 px-3 py-1">{group.name}</span>}
              {v.balance === 0 && <span className="rounded-full bg-slate-100 px-3 py-1">{t('voucher.usedUp')}</span>}
              {v.status === 'archived' && <span className="rounded-full bg-slate-100 px-3 py-1">{t('voucher.archived')}</span>}
            </div>
          )}

          {v.notes && (
            <div>
              <div className="text-sm text-slate-500">{t('voucher.notes')}</div>
              <p className="whitespace-pre-wrap">{v.notes}</p>
            </div>
          )}

          <div className="grid gap-2">
            {(v.code || v.link) && (
              <Button onClick={() => setAtRegister(true)}>
                <BarcodeIcon /> {t('register.show')}
              </Button>
            )}
            <Button variant={v.code || v.link ? 'secondary' : 'primary'} onClick={() => setUpdating('update')}>
              {t('voucher.updateBalance')}
            </Button>
            {link && (
              <Button variant="secondary" onClick={checkBalance}>
                <External /> {t('voucher.checkBalance')}
              </Button>
            )}
          </div>
        </div>
      </Card>

      <h2 className="mt-6 mb-1 px-1 font-semibold">{t('voucher.history')}</h2>
      <Card className="py-0">
        {history.length ? (
          <ul className="divide-y divide-slate-100">
            {history.map((h) => (
              <HistoryRow key={h.id} h={h} memberName={names.get(h.member_id) || ''} />
            ))}
          </ul>
        ) : (
          <p className="py-4 text-slate-500">{t('voucher.noHistory')}</p>
        )}
      </Card>

      <div className="mt-6 grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          disabled={archive.isPending}
          onClick={() => run(() => archive.mutateAsync({ id: v.id, archived: v.status !== 'archived' }))}
        >
          {archive.isPending ? <Spinner /> : <ArchiveIcon />}
          {v.status === 'archived' ? t('voucher.restore') : t('voucher.archive')}
        </Button>
        <Button
          variant="danger"
          disabled={del.isPending}
          onClick={() => {
            if (!window.confirm(t('voucher.deleteConfirm'))) return;
            run(
              () => del.mutateAsync({ id: v.id }),
              () => {
                toast(t('voucher.deleted'));
                navigate('/', { replace: true });
              },
            );
          }}
        >
          {del.isPending ? <Spinner /> : <Trash />}
          {t('common.delete')}
        </Button>
      </div>

      <UpdateBalanceSheet
        key={v.id + String(updating)}
        voucher={v}
        open={updating !== null}
        initialMode={updating === 'check' ? 'set' : undefined}
        fromCheck={updating === 'check'}
        onClose={() => setUpdating(null)}
      />
      {atRegister && (
        <Suspense fallback={null}>
          <RegisterView voucher={v} title={typeName(type, lang)} onClose={closeRegister} />
        </Suspense>
      )}
    </>
  );
}
