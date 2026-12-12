import { useState } from 'react';
import { useI18n } from '../i18n/index.tsx';
import { typeName, type BalanceSlice } from '../lib/vouchers.ts';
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

/** A pie (donut) of the available balance by voucher type, with a list of every slice's name, amount and share. */
export function BalanceChart({ slices, total, unknownCount }: { slices: BalanceSlice[]; total: number; unknownCount: number }) {
  const { t, lang } = useI18n();
  const [selected, setSelected] = useState<number | null>(null);
  const name = (s: BalanceSlice) => (s.typeId ? typeName(s.type, lang) : t('chart.other'));
  const pct = (share: number) => `${Math.round(share * 100)}%`;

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
      <div className="relative mx-auto w-56 max-w-full">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="block w-full" role="img" aria-label={t('chart.title')}>
          {slices.length === 1 ? (
            <circle
              cx={C}
              cy={C}
              r={(R_OUT + R_IN) / 2}
              fill="none"
              stroke={slices[0]!.color}
              strokeWidth={R_OUT - R_IN}
              onClick={() => setSelected(selected === 0 ? null : 0)}
            />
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
                onClick={() => setSelected(selected === i ? null : i)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setSelected(i)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && setSelected(null)}
              >
                <title>{`${name(slices[i]!)}: ${pct(slices[i]!.share)}`}</title>
              </path>
            ))
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
          <span className="line-clamp-2 text-xs text-slate-600">{focus ? name(focus) : t('wallet.available')}</span>
          <Money value={focus ? focus.total : total} className="text-xl font-bold text-slate-900" />
          {focus && <span className="text-xs text-slate-600 tabular-nums">{pct(focus.share)}</span>}
        </div>
      </div>

      <ul className="mt-4 divide-y divide-slate-200 rounded-2xl bg-white ring-1 ring-slate-200">
        {slices.map((s, i) => (
          <li key={s.typeId || 'other'}>
            <button
              type="button"
              onClick={() => setSelected(selected === i ? null : i)}
              className={`flex w-full items-center gap-3 px-3 py-2.5 text-start ${selected === i ? 'bg-slate-100' : ''}`}
            >
              <span className="inline-block size-3 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="min-w-0 flex-1 truncate text-slate-900">{name(s)}</span>
              <span className="w-10 shrink-0 text-end text-sm text-slate-500 tabular-nums">{pct(s.share)}</span>
              <Money value={s.total} className="w-20 shrink-0 text-end font-semibold text-slate-900" />
            </button>
          </li>
        ))}
      </ul>
      {unknownCount > 0 && <p className="mt-2 text-sm text-slate-600">{t('chart.unknown', { n: unknownCount })}</p>}
    </div>
  );
}
