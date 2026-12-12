import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useBootstrap, useData } from '../api/hooks.ts';
import type { Group, Voucher, VoucherType } from '../api/types.ts';
import { PageHeader } from '../components/Layout.tsx';
import { MonthlyReminder } from '../components/MonthlyReminder.tsx';
import { ScriptUpdateNotice } from '../components/ScriptUpdate.tsx';
import { ChevronDown, Plus, Refresh, Search, X } from '../components/icons.tsx';
import { BalanceChart } from '../components/BalanceChart.tsx';
import { Card, IconButton, inputClass, Ltr, Sheet } from '../components/ui.tsx';
import { ExpiryBadge, Money, TypeDot } from '../components/voucher-bits.tsx';
import { useI18n } from '../i18n/index.tsx';
import { balanceParts, buildWallet, typeName } from '../lib/vouchers.ts';

function PieIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-9-9v9z" />
      <path d="M15 3.5A9 9 0 0 1 20.5 9H15z" />
    </svg>
  );
}

function VoucherRow({ v, type, group }: { v: Voucher; type: VoucherType | undefined; group?: Group }) {
  const { t, lang } = useI18n();
  const inactive = v.status === 'archived' || v.balance === 0;
  return (
    <Link
      to={`/v/${v.id}`}
      className={`flex items-center gap-3 rounded-xl px-3 py-3 active:bg-slate-100 ${inactive ? 'opacity-60' : ''}`}
    >
      <div className="min-w-0 flex-1">
        <Ltr className="block truncate font-mono text-[15px] text-slate-900">{v.code}</Ltr>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          {inactive && <TypeDot type={type} className="size-2" />}
          {inactive && <span>{typeName(type, lang)}</span>}
          <ExpiryBadge voucher={v} showOk />
          {group && <span className="rounded-full bg-slate-100 px-2 py-0.5">{group.name}</span>}
          {v.status === 'archived' && <span>{t('voucher.archived')}</span>}
          {v.notes && <span className="truncate">{v.notes}</span>}
        </div>
      </div>
      <Money value={v.balance} className={`shrink-0 text-lg font-semibold ${v.balance === null ? 'text-sm' : ''}`} />
    </Link>
  );
}

export function Wallet() {
  const { t, lang } = useI18n();
  const data = useData();
  const { refetch, isFetching } = useBootstrap();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [showChart, setShowChart] = useState(false);

  const wallet = useMemo(() => buildWallet(data.vouchers, data.types, { query, groupId }), [data, query, groupId]);
  const typeById = useMemo(() => new Map(data.types.map((ty) => [ty.id, ty])), [data.types]);
  const groupById = useMemo(() => new Map(data.groups.map((g) => [g.id, g])), [data.groups]);
  const parts = useMemo(() => balanceParts(wallet.sections), [wallet.sections]);
  const multiGroup = data.groups.length > 1;
  const empty = data.vouchers.length === 0;

  return (
    <>
      <PageHeader
        title={t('wallet.title')}
        actions={
          <IconButton label={t('common.refresh')} onClick={() => refetch()} disabled={isFetching}>
            <Refresh className={isFetching ? 'animate-spin' : ''} />
          </IconButton>
        }
      />

      <ScriptUpdateNotice />
      <MonthlyReminder />

      <Card className="relative mb-4 bg-gradient-to-br from-teal-700 to-teal-900 text-white ring-0">
        <button
          type="button"
          onClick={() => setShowChart(true)}
          aria-label={t('chart.title')}
          className="absolute inset-0 rounded-[inherit] active:bg-white/10"
        />
        <span className="pointer-events-none absolute end-4 top-4 flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium">
          <PieIcon /> {t('wallet.breakdown')}
        </span>
        <div className="text-sm opacity-80">{t('wallet.available')}</div>
        <Money value={wallet.total} className="block text-4xl font-bold" />
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm opacity-90">
          <span>{t('wallet.count', { n: wallet.activeCount })}</span>
          {wallet.unknownCount > 0 && <span>{t('wallet.unknownCount', { n: wallet.unknownCount })}</span>}
          {wallet.soonCount > 0 && (
            <span className="rounded-full bg-amber-300 px-2 font-medium text-amber-950">{t('wallet.soonCount', { n: wallet.soonCount })}</span>
          )}
        </div>
      </Card>

      {showChart && (
        <Sheet open title={t('chart.title')} onClose={() => setShowChart(false)}>
          <BalanceChart parts={parts} unknownCount={wallet.unknownCount} />
        </Sheet>
      )}

      {!empty && (
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('wallet.search')}
            className={`${inputClass} ps-10 pe-10`}
          />
          {query && (
            <IconButton label={t('common.clear')} className="absolute end-0 top-0 text-base" onClick={() => setQuery('')}>
              <X />
            </IconButton>
          )}
        </div>
      )}

      {multiGroup && (
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {[{ id: '', name: t('wallet.allGroups') }, ...data.groups].map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGroupId(g.id)}
              className={`min-h-9 shrink-0 rounded-full px-4 text-sm font-medium ${
                groupId === g.id ? 'bg-teal-700 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-300'
              }`}
            >
              {g.name}
            </button>
          ))}
        </div>
      )}

      {empty ? (
        <Card className="py-10 text-center">
          <p className="text-lg font-semibold">{t('wallet.empty')}</p>
          <p className="mt-1 text-slate-600">{t('wallet.emptyHint')}</p>
        </Card>
      ) : wallet.sections.length === 0 && wallet.inactive.length === 0 ? (
        <p className="py-8 text-center text-slate-600">{t('wallet.noResults')}</p>
      ) : null}

      <div className="space-y-4">
        {wallet.sections.map((s) => (
          <Card key={s.typeId} className="p-1">
            <div className="flex items-center gap-2 px-3 pt-3 pb-1">
              <TypeDot type={s.type} />
              <h2 className="min-w-0 flex-1 truncate font-semibold">{typeName(s.type, lang)}</h2>
              <span className="text-sm text-slate-500">
                <Money value={s.total} className="font-semibold text-slate-800" />
                {s.unknown > 0 && ' +?'}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {s.vouchers.map((v) => (
                <VoucherRow key={v.id} v={v} type={s.type} group={multiGroup && !groupId ? groupById.get(v.group_id) : undefined} />
              ))}
            </div>
          </Card>
        ))}
      </div>

      {wallet.inactive.length > 0 && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setShowInactive((x) => !x)}
            className="flex min-h-11 w-full items-center justify-center gap-1 text-sm font-medium text-slate-600"
            aria-expanded={showInactive}
          >
            {showInactive ? t('wallet.hideInactive') : t('wallet.showInactive', { n: wallet.inactive.length })}
            <ChevronDown className={showInactive ? 'rotate-180' : ''} />
          </button>
          {showInactive && (
            <Card className="mt-2 divide-y divide-slate-100 p-1">
              {wallet.inactive.map((v) => (
                <VoucherRow key={v.id} v={v} type={typeById.get(v.type_id)} />
              ))}
            </Card>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => navigate('/new')}
        aria-label={t('wallet.add')}
        title={t('wallet.add')}
        className="fixed end-[max(1rem,calc(50%-14rem+1rem))] bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-full bg-teal-700 text-3xl text-white shadow-lg active:bg-teal-800"
      >
        <Plus />
      </button>
    </>
  );
}
