/**
 * Which barcode to show at the register for a voucher. Pure functions; the drawing itself
 * (zxing-wasm writer) lives in components/RegisterView.tsx.
 *
 * Two sets of names: the scanner reports formats as `ean_13`, `qr_code`… (this is what the
 * sheet stores in Vouchers.barcode_format), and the writer takes `EAN13`, `QRCode`….
 */
import type { Voucher } from '../api/types.ts';

/** Formats the writer can draw, by their writer names. */
export type WriterFormat =
  | 'EAN13'
  | 'EAN8'
  | 'UPCA'
  | 'UPCE'
  | 'Code128'
  | 'Code39'
  | 'Code93'
  | 'ITF'
  | 'Codabar'
  | 'QRCode'
  | 'DataMatrix'
  | 'PDF417'
  | 'Aztec';

/** Scanner name → writer name. The keys are also the values the backend accepts. */
export const SCANNER_TO_WRITER: Record<string, WriterFormat> = {
  ean_13: 'EAN13',
  ean_8: 'EAN8',
  upc_a: 'UPCA',
  upc_e: 'UPCE',
  code_128: 'Code128',
  code_39: 'Code39',
  code_93: 'Code93',
  itf: 'ITF',
  codabar: 'Codabar',
  qr_code: 'QRCode',
  data_matrix: 'DataMatrix',
  pdf417: 'PDF417',
  aztec: 'Aztec',
};

export const BARCODE_FORMATS = Object.keys(SCANNER_TO_WRITER);

export function toWriterFormat(scannerFormat: string | undefined | null): WriterFormat | null {
  return (scannerFormat && SCANNER_TO_WRITER[scannerFormat.trim().toLowerCase()]) || null;
}

export function toScannerFormat(format: WriterFormat): string {
  return BARCODE_FORMATS.find((k) => SCANNER_TO_WRITER[k] === format) || '';
}

const LINEAR: ReadonlySet<WriterFormat> = new Set(['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'Code93', 'ITF', 'Codabar']);

/** One-dimensional (bars) as opposed to 2-D (QR and friends). */
export function isLinear(format: WriterFormat): boolean {
  return LINEAR.has(format);
}

/** GTIN check digit (EAN-13, EAN-8, UPC-A): the last digit makes the weighted sum a multiple of 10. */
export function gtinCheckOk(digits: string): boolean {
  if (!/^\d{8,14}$/.test(digits)) return false;
  let sum = 0;
  for (let i = digits.length - 2, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += Number(digits[i]) * w;
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

/** UPC-E (8 digits, number system 0 or 1) expanded to UPC-A, to check its check digit. */
export function upcEToUpcA(upce: string): string | null {
  if (!/^[01]\d{7}$/.test(upce)) return null;
  const [ns, d1, d2, d3, d4, d5, d6, check] = upce;
  let body: string;
  if ('012'.includes(d6)) body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
  else if (d6 === '3') body = `${d1}${d2}${d3}00000${d4}${d5}`;
  else if (d6 === '4') body = `${d1}${d2}${d3}${d4}00000${d5}`;
  else body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
  return `${ns}${body}${check}`;
}

const PRINTABLE_ASCII = /^[\x20-\x7e]+$/;

/** Whether `text` can be drawn as `format` and reads back as exactly `text`. */
export function canEncode(format: WriterFormat, text: string): boolean {
  if (!text) return false;
  switch (format) {
    case 'EAN13':
      return /^\d{13}$/.test(text) && gtinCheckOk(text);
    case 'EAN8':
      return /^\d{8}$/.test(text) && gtinCheckOk(text);
    case 'UPCA':
      return /^\d{12}$/.test(text) && gtinCheckOk(text);
    case 'UPCE': {
      const a = upcEToUpcA(text);
      return !!a && gtinCheckOk(a);
    }
    case 'ITF':
      return /^(\d\d)+$/.test(text);
    case 'Code39':
      return /^[0-9A-Z .$/+%-]+$/.test(text);
    case 'Codabar':
      return /^[A-D][0-9$:/.+-]+[A-D]$/i.test(text);
    case 'Code128':
    case 'Code93':
      return PRINTABLE_ASCII.test(text);
    default:
      return text.length <= 1000;
  }
}

type BarcodeVoucher = Pick<Voucher, 'code' | 'link' | 'barcode_format'>;

/** What the barcode holds: the code (spaces removed, cards print them in groups), or else the voucher's link. */
export function barcodeText(v: BarcodeVoucher): string {
  const code = (v.code || '').replace(/\s+/g, '');
  return code || (v.link || '').trim();
}

/** The best bar format for a code by its shape: a valid EAN-13 / EAN-8 / UPC-A, else Code 128. */
function autoLinear(text: string): WriterFormat | null {
  if (canEncode('EAN13', text)) return 'EAN13';
  if (canEncode('EAN8', text)) return 'EAN8';
  if (canEncode('UPCA', text)) return 'UPCA';
  if (canEncode('Code128', text)) return 'Code128';
  return null;
}

/** The format the "Barcode" option shows, or null when the code cannot be drawn as bars (e.g. Hebrew, or only a link). */
export function linearFormat(v: BarcodeVoucher): WriterFormat | null {
  const text = barcodeText(v);
  if (!text || !(v.code || '').trim()) return null;
  const stored = toWriterFormat(v.barcode_format);
  if (stored && isLinear(stored) && canEncode(stored, text)) return stored;
  return autoLinear(text);
}

/**
 * The format to show first: the format the code was scanned in (when it still fits the code),
 * else a guess from the code's shape, else QR. A voucher with only a link gets a QR of the link.
 * null = nothing to show.
 */
export function defaultFormat(v: BarcodeVoucher): WriterFormat | null {
  const text = barcodeText(v);
  if (!text) return null;
  if (!(v.code || '').trim()) return 'QRCode';
  const stored = toWriterFormat(v.barcode_format);
  if (stored && canEncode(stored, text)) return stored;
  return autoLinear(text) || 'QRCode';
}

/** 16-digit card numbers in groups of four, for reading aloud; anything else as is. */
export function groupCode(code: string): string {
  const digits = code.replace(/[\s-]/g, '');
  return /^\d{16}$/.test(digits) ? digits.replace(/(\d{4})(?=\d)/g, '$1 ') : code;
}
