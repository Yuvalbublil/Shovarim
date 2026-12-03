import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/index.tsx';
import { ImageIcon, X } from './icons.tsx';
import { Button, IconButton, Spinner } from './ui.tsx';

const FORMATS = [
  'qr_code',
  'ean_13',
  'ean_8',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'upc_a',
  'upc_e',
  'codabar',
  'data_matrix',
  'pdf417',
  'aztec',
] as const;

/** `format` is the scanner's name for the symbology: 'ean_13', 'qr_code', 'code_128'… */
export interface Detected {
  rawValue: string;
  format: string;
}

interface Detector {
  detect(source: ImageBitmapSource): Promise<Detected[]>;
}

let detectorPromise: Promise<Detector> | null = null;

/**
 * ZXing (WebAssembly) via the barcode-detector ponyfill: works the same on iPhone and Android.
 * The .wasm file is served from this site (not a CDN) so it also works offline once cached.
 */
export function getDetector(): Promise<Detector> {
  detectorPromise ||= (async () => {
    const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
      import('barcode-detector/ponyfill'),
      import('zxing-wasm/reader/zxing_reader.wasm?url'),
    ]);
    prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
    });
    return new BarcodeDetector({ formats: [...FORMATS] }) as Detector;
  })();
  return detectorPromise;
}

export async function detectInImage(file: Blob): Promise<Detected | null> {
  const detector = await getDetector();
  const bitmap = await createImageBitmap(file);
  try {
    const found = await detector.detect(bitmap);
    return found.length ? found[0] : null;
  } finally {
    bitmap.close();
  }
}

/** Full-screen camera scanner with a "from photo" fallback (handy for Buyme screenshots). */
export function BarcodeScanner({
  onDetected,
  onClose,
}: {
  onDetected: (value: string, format: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<'starting' | 'scanning' | 'nocamera'>('starting');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const doneRef = useRef(false);

  const finish = (found: Detected) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDetected(found.rawValue.trim(), found.format || '');
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (cancelled) return;
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play();
        setStatus('scanning');
        const detector = await getDetector();
        const tick = async () => {
          if (cancelled || doneRef.current) return;
          try {
            if (video.readyState >= 2) {
              const found = await detector.detect(video);
              if (found.length) return finish(found[0]);
            }
          } catch {
            /* keep trying */
          }
          timer = window.setTimeout(tick, 250);
        };
        tick();
      } catch {
        if (!cancelled) setStatus('nocamera');
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setMessage('');
    try {
      const found = await detectInImage(file);
      if (found) finish(found);
      else setMessage(t('scan.notFound'));
    } catch {
      setMessage(t('scan.notFound'));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={t('scan.title')}>
      <div className="flex items-center justify-between px-2 pt-[env(safe-area-inset-top)]">
        <h2 className="ps-2 text-lg font-semibold">{t('scan.title')}</h2>
        <IconButton label={t('common.close')} className="text-white active:bg-white/20" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        <video ref={videoRef} className="absolute inset-0 size-full object-cover" playsInline muted />
        {status === 'scanning' && <div className="relative h-40 w-4/5 max-w-sm rounded-2xl border-4 border-white/80 shadow-[0_0_0_100vmax_rgba(0,0,0,0.45)]" />}
        {status === 'starting' && (
          <p className="relative flex items-center gap-2">
            <Spinner /> {t('scan.loading')}
          </p>
        )}
        {status === 'nocamera' && <p className="relative max-w-xs px-4 text-center">{t('scan.noCamera')}</p>}
      </div>
      <div className="space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center">
        {status === 'scanning' && <p className="text-sm text-white/80">{t('scan.hint')}</p>}
        {message && <p className="text-sm font-medium text-amber-300" role="alert">{message}</p>}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} data-testid="scan-file" />
        <Button variant="secondary" className="w-full" onClick={() => fileRef.current?.click()} disabled={busy}>
          {busy ? <Spinner /> : <ImageIcon />} {t('scan.fromPhoto')}
        </Button>
      </div>
    </div>
  );
}
