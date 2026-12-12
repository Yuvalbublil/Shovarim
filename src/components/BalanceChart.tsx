import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/index.tsx';
import { balanceSlices, CHART_OTHER, typeName, type BalancePart, type BalanceSlice } from '../lib/vouchers.ts';
import { Money } from './voucher-bits.tsx';

const SIZE = 200;
const C = SIZE / 2;
const R_OUT = 92;
const R_IN = 60;
const SURFACE = '#f8fafc'; // the sheet's background: the 2px gap between slices

function point(r: number, angle: number) {
  // 0 = 12 o'clock, clockwise.
  return [C + r * Math.sin(angle), C - r * Math.cos(angle)] as const;
}

function slicePath(start: number, end: number) {
  const large = end - start > Math.PI ? 1 : 0;
  const [x1, y1] = point(R_OUT, start);
  const [x2, y2] = point(R_OUT, end);
  const [x3, y3] = point(R_IN, end);
  const [x4, y4] = point(R_IN, start);
  return `M${x1} ${y1}A${R_OUT} ${R_OUT} 0 ${large} 1 ${x2} ${y2}L${x3} ${y3}A${R_IN} ${R_IN} 0 ${large} 0 ${x4} ${y4}Z`;
}

/**
 * A pie (donut) of the available balance by voucher type, with a list of every type's amount and share.
 * The smallest types fold into "Other"; tapping it shows those types as a pie of their own.
 */
export function BalanceChart({ parts, unknownCount }: { parts: BalancePart[]; unknownCount: number }) {
  const { t, lang } = useI18n();
  // The "Other" slices opened so far: each level shows the parts folded into the previous level's "Other".
  const [levels, setLevels] = useState<BalancePart[][]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const shown = levels.length ? levels[levels.length - 1]! : parts;
  const slices = useMemo(() => balanceSlices(shown), [shown]);
  const total = Math.round(shown.reduce((n, p) => n + p.total, 0) * 100) / 100;
  const grand = parts.reduce((n, p) => n + p.total, 0);

  const name = (s: { typeId: string; type: BalancePart['type'] }) => (s.typeId ? typeName(s.type, lang) : t('chart.other'));
  const pct = (share: number) => `${share > 0 && share < 0.01 ? '<1' : Math.round(share * 100)}%`;
  const open = (s: BalanceSlice) => {
    setLevels([...levels, s.rest]);
    setSelected(null);
  };
  const back = () => {
    setLevels(levels.slice(0, -1));
    setSelected(null);
  };
  const tap = (i: number) => {
    const s = slices[i]!;
    if (!s.typeId) return open(s);
    setSelected(selected === i ? null : i);
  };

  if (!slices.length) return <p className="py-6 text-center text-slate-600">{t('chart.empty')}</p>;

  let angle = 0;
  const arcs = slices.map((s) => {
    const start = angle;
    angle += s.share * 2 * Math.PI;
    return { start, end: angle };
  });
  const focus = selected === null ? null : slices[selected];

  return (
    <div>
      {levels.length > 0 && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <button type="button" onClick={back} className="rounded-full bg-white px-3 py-1.5 text-sm font-medium text-teal-800 ring-1 ring-slate-300">
            {levels.length > 1 ? t('chart.back') : t('chart.allTypes')}
          </button>
          <span className="text-sm text-slate-600">{t('chart.otherShare', { pct: pct(total / grand) })}</span>
        </div>
      )}

      <div className="relative mx-auto w-56 max-w-full">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="block w-full" role="img" aria-label={t('chart.title')}>
          {slices.length === 1 ? (
            <circle cx={C} cy={C} r={(R_OUT + R_IN) / 2} fill="none" stroke={slices[0]!.color} strokeWidth={R_OUT - R_IN} />
          ) : (
            arcs.map((a, i) => (
              <path
                key={slices[i]!.typeId || 'other'}
                d={slicePath(a.start, a.end)}
                fill={slices[i]!.color}
                stroke={SURFACE}
                strokeWidth={2}
                strokeLinejoin="round"
                opacity={selected === null || selected === i ? 1 : 0.35}
                className="cursor-pointer transition-opacity"
                onClick={() => tap(i)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && slices[i]!.typeId && setSelected(i)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && setSelected(null)}
              >
                <title>{`${name(slices[i]!)}: ${pct(slices[i]!.share)}`}</title>
              </path>
            ))
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
          <span className="line-clamp-2 text-xs text-slate-600">
            {focus ? name(focus) : levels.length ? t('chart.other') : t('wallet.available')}
          </span>
          <Money value={focus ? focus.total : total} className="text-xl font-bold text-slate-900" />
          {focus && <span className="text-xs text-slate-600 tabular-nums">{pct(focus.share)}</span>}
        </div>
      </div>

      <ul className="mt-4 divide-y divide-slate-200 rounded-2xl bg-white ring-1 ring-slate-200">
        {slices.map((s, i) => (
          <li key={s.typeId || 'other'}>
            <button
              type="button"
              onClick={() => tap(i)}
              className={`flex w-full items-center gap-3 px-3 py-2.5 text-start ${selected === i ? 'bg-slate-100' : ''}`}
            >
              <span className="inline-block size-3 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="min-w-0 flex-1 truncate text-slate-900">
                {name(s)}
                {!s.typeId && <span className="ms-2 text-sm text-teal-700">{t('chart.open')}</span>}
              </span>
              <span className="w-10 shrink-0 text-end text-sm text-slate-500 tabular-nums">{pct(s.share)}</span>
              <Money value={s.total} className="w-20 shrink-0 text-end font-semibold text-slate-900" />
            </button>
            {s.rest.length > 0 && (
              <ul className="pb-1">
                {s.rest.map((p) => (
                  <li key={p.typeId} className="flex items-center gap-3 py-1.5 ps-8 pe-3 text-sm">
                    <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: CHART_OTHER }} />
                    <span className="min-w-0 flex-1 truncate text-slate-700">{name(p)}</span>
                    <span className="w-10 shrink-0 text-end text-slate-500 tabular-nums">{pct(p.total / total)}</span>
                    <Money value={p.total} className="w-20 shrink-0 text-end text-slate-700" />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {unknownCount > 0 && levels.length === 0 && <p className="mt-2 text-sm text-slate-600">{t('chart.unknown', { n: unknownCount })}</p>}
    </div>
  );
}
