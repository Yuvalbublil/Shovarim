import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useUpdateVoucher } from '../api/hooks.ts';
import type { Voucher } from '../api/types.ts';
import { useI18n } from '../i18n/index.tsx';
import {
  barcodeText,
  defaultFormat,
  groupCode,
  isLinear,
  linearFormat,
  toScannerFormat,
  type WriterFormat,
} from '../lib/barcode.ts';
import { X } from './icons.tsx';
import { IconButton, Ltr, Segmented, Spinner } from './ui.tsx';

type WriteBarcode = (typeof import('zxing-wasm/writer'))['writeBarcode'];

let writerPromise: Promise<WriteBarcode> | null = null;

/**
 * ZXing's barcode writer (WebAssembly), loaded on first use. The .wasm file is served from this
 * site and precached by the service worker, so it also works offline.
 */
function getWriter(): Promise<WriteBarcode> {
  writerPromise ||= (async () => {
    const [{ writeBarcode, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
      import('zxing-wasm/writer'),
      import('zxing-wasm/writer/zxing_writer.wasm?url'),
    ]);
    prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
    });
    return writeBarcode;
  })();
  writerPromise.catch(() => (writerPromise = null)); // try again next time
  return writerPromise;
}

/** The writer's SVG at scale 1: one unit per module, quiet zones included. */
interface Drawn {
  width: number;
  height: number;
  path: string;
}

function parseSvg(svg: string): Drawn | null {
  const size = /<svg[^>]*\swidth="(\d+(?:\.\d+)?)"[^>]*\sheight="(\d+(?:\.\d+)?)"/.exec(svg);
  const paths = [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
  if (!size || !paths.length) return null;
  return { width: Number(size[1]), height: Number(size[2]), path: paths.join('') };
}

/** Size in CSS px with a whole number of screen pixels per module, so every bar comes out the same width. */
function crispSize(modules: number, available: number) {
  const dpr = window.devicePixelRatio || 1;
  const perModule = Math.floor((available * dpr) / modules);
  return perModule >= 1 ? (perModule * modules) / dpr : available;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Keeps the screen on while the code is shown (where the browser supports it). */
function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let closed = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || lock) return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (closed) void l.release().catch(() => {});
        else {
          lock = l;
          l.addEventListener('release', () => lock === l && (lock = null));
        }
      } catch {
        /* not allowed (e.g. battery saver): the screen just dims as usual */
      }
    };
    // The browser drops the lock when the app is hidden; take it again on return.
    const onVisibility = () => void acquire();
    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void lock?.release().catch(() => {});
      lock = null;
    };
  }, []);
}

type Mode = 'bars' | 'qr';

/** Full-screen code for the cashier to scan from the phone: barcode or QR, the code, and the PIN. */
export function RegisterView({ voucher, title, onClose }: { voucher: Voucher; title: string; onClose: () => void }) {
  const { t, dir } = useI18n();
  const update = useUpdateVoucher();
  const text = barcodeText(voucher);
  const bars = linearFormat(voucher);
  const [format, setFormat] = useState<WriterFormat | null>(() => defaultFormat(voucher));
  const [result, setResult] = useState<{ key: string; symbol: Drawn | null }>({ key: '', symbol: null });
  const [boxRef, boxWidth] = useWidth<HTMLDivElement>();
  const dialogRef = useRef<HTMLDivElement>(null);
  useWakeLock();

  const key = `${format}\n${text}`;
  const status = !format ? 'error' : result.key !== key ? 'loading' : result.symbol ? 'ready' : 'error';

  useEffect(() => {
    if (!format) return;
    let cancelled = false;
    getWriter()
      .then((write) => write(text, { format, scale: 1 }))
      .then((r) => (r.error ? null : parseSvg(r.svg)))
      .catch(() => null)
      .then((symbol) => !cancelled && setResult({ key: `${format}\n${text}`, symbol }));
    return () => {
      cancelled = true;
    };
  }, [format, text]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, []);

  const choose = (mode: Mode) => {
    const next: WriterFormat | null = mode === 'qr' ? 'QRCode' : bars;
    if (!next || next === format) return;
    setFormat(next);
    // Remember the choice for next time. Best effort: offline it simply isn't saved.
    const barcode_format = toScannerFormat(next);
    if (barcode_format !== (voucher.barcode_format || '')) {
      update.mutate({ id: voucher.id, patch: { barcode_format } }, { onError: () => {} });
    }
  };

  const symbol = status === 'ready' ? result.symbol! : null;
  const shownCode = groupCode(voucher.code || '');
  const linear = !!format && isLinear(format);
  let svgWidth = 0;
  let svgHeight = 0;
  if (symbol && boxWidth) {
    if (linear) {
      svgWidth = crispSize(symbol.width, boxWidth);
      svgHeight = Math.round(Math.min(Math.max(svgWidth * 0.5, 140), 240));
    } else {
      const side = crispSize(symbol.width, Math.min(boxWidth, 320, window.innerHeight * 0.45));
      svgWidth = side;
      svgHeight = (side * symbol.height) / symbol.width;
    }
  }

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-white text-slate-900 outline-none"
      role="dialog"
      aria-modal="true"
      aria-label={t('register.show')}
    >
      <div className="flex items-center justify-between gap-2 px-2 pt-[env(safe-area-inset-top)]">
        <h2 className="min-w-0 truncate ps-2 text-lg font-semibold">{title}</h2>
        <IconButton label={t('common.close')} onClick={onClose}>
          <X />
        </IconButton>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-5 overflow-y-auto px-4 py-4">
        <div ref={boxRef} className="flex min-h-32 w-full max-w-xl items-center justify-center" dir="ltr">
          {status === 'loading' && (
            <p className="flex items-center gap-2 text-slate-600" dir={dir}>
              <Spinner /> {t('register.loading')}
            </p>
          )}
          {status === 'error' && (
            <p className="max-w-xs text-center font-medium text-red-700" role="alert" dir={dir}>
              {t('register.error')}
            </p>
          )}
          {symbol && svgWidth > 0 && (
            <div className="bg-white p-2" data-testid="register-barcode" data-format={format}>
              <svg
                viewBox={`0 0 ${symbol.width} ${symbol.height}`}
                width={svgWidth}
                height={svgHeight}
                preserveAspectRatio={linear ? 'none' : 'xMidYMid meet'}
                shapeRendering="crispEdges"
                role="img"
                aria-label={voucher.code || voucher.link}
                className="block"
              >
                <rect width={symbol.width} height={symbol.height} fill="#fff" />
                <path d={symbol.path} fill="#000" />
              </svg>
            </div>
          )}
        </div>

        <div className="w-full max-w-xl space-y-2 text-center">
          {voucher.code ? (
            <p
              className={`font-mono font-semibold tracking-wide break-all select-all ${shownCode.length > 14 ? 'text-2xl' : 'text-3xl'}`}
              dir="ltr"
              data-testid="register-code"
            >
              {shownCode}
            </p>
          ) : (
            <p className="text-sm break-all text-slate-600" dir="ltr">
              {voucher.link}
            </p>
          )}
          {voucher.pin && (
            <p className="text-lg">
              <span className="text-slate-500">{t('voucher.pin')}: </span>
              <Ltr className="font-mono font-semibold">{voucher.pin}</Ltr>
            </p>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-md space-y-3 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Segmented<Mode>
          value={linear ? 'bars' : 'qr'}
          onChange={choose}
          options={[
            { value: 'bars', label: t('register.barcode'), disabled: !bars },
            { value: 'qr', label: t('register.qr') },
          ]}
        />
        <p className="text-center text-sm text-slate-500">{t('register.tip')}</p>
      </div>
    </div>
  );
}
