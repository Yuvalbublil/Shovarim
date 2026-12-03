import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useData } from '../api/hooks.ts';
import type { VoucherType } from '../api/types.ts';
import { PageHeader } from '../components/Layout.tsx';
import { Pencil, Plus } from '../components/icons.tsx';
import { TypeFormSheet } from '../components/TypeFormSheet.tsx';
import { Button, Card, IconButton } from '../components/ui.tsx';
import { TypeDot } from '../components/voucher-bits.tsx';
import { useI18n } from '../i18n/index.tsx';
import { formatMoney, hostOf } from '../lib/format.ts';
import { isInactive, typeName } from '../lib/vouchers.ts';

export function Types() {
  const { t, lang } = useI18n();
  const data = useData();
  const isAdmin = data.me.role === 'admin';
  const [editing, setEditing] = useState<VoucherType | 'new' | null>(null);

  const types = useMemo(
    () => data.types.filter((ty) => !ty.deleted).sort((a, b) => typeName(a, lang).localeCompare(typeName(b, lang), lang)),
    [data.types, lang],
  );
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    data.vouchers.filter((v) => !isInactive(v)).forEach((v) => m.set(v.type_id, (m.get(v.type_id) || 0) + 1));
    return m;
  }, [data.vouchers]);

  return (
    <>
      <PageHeader
        title={t('types.title')}
        actions={
          <Button variant="ghost" onClick={() => setEditing('new')}>
            <Plus /> {t('types.add')}
          </Button>
        }
      />
      <p className="mb-3 px-1 text-sm text-slate-600">{t('types.hint')}</p>

      {types.length === 0 && <p className="py-8 text-center text-slate-600">{t('types.empty')}</p>}

      <Card className="divide-y divide-slate-100 p-1">
        {types.map((ty) => {
          const other = lang === 'he' ? ty.name_en : ty.name_he;
          return (
            <div key={ty.id} className="flex items-center gap-3 px-3 py-3">
              <TypeDot type={ty} className="size-4" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">
                  {typeName(ty, lang)}
                  {other && other !== typeName(ty, lang) && <span className="ms-2 text-sm font-normal text-slate-500">{other}</span>}
                </div>
                <div className="flex flex-wrap gap-x-2 text-xs text-slate-500">
                  {ty.balance_url && <bdi dir="ltr">{hostOf(ty.balance_url)}</bdi>}
                  {ty.url_per_voucher && <span className="rounded-full bg-slate-100 px-2">{t('types.perVoucherBadge')}</span>}
                  {ty.default_amount != null && <span>{t('types.defaultBadge', { amount: formatMoney(ty.default_amount, lang) })}</span>}
                  {counts.get(ty.id) ? <span>{t('types.vouchersCount', { n: counts.get(ty.id)! })}</span> : null}
                </div>
              </div>
              <Link
                to={`/new?type=${ty.id}`}
                aria-label={t('types.addVoucher')}
                title={t('types.addVoucher')}
                className="inline-flex size-11 items-center justify-center rounded-full text-xl text-teal-700 active:bg-teal-50"
              >
                <Plus />
              </Link>
              {isAdmin && (
                <IconButton label={t('common.edit')} onClick={() => setEditing(ty)}>
                  <Pencil />
                </IconButton>
              )}
            </div>
          );
        })}
      </Card>

      {editing && (
        <TypeFormSheet
          key={editing === 'new' ? 'new' : editing.id}
          open
          type={editing === 'new' ? undefined : editing}
          canDelete={isAdmin}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
