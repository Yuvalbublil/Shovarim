import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Voucher, VoucherType } from '../src/api/types.ts';
import { ApiError } from '../src/api/client.ts';
import { buildInviteLink, isAllowedApiUrl, parseInvite } from '../src/api/session.ts';
import { en } from '../src/i18n/en.ts';
import { he } from '../src/i18n/he.ts';
import { errorMessage, translate } from '../src/i18n/index.tsx';
import { CODE_GS_URL, scriptOutdated } from '../src/lib/scriptUpdate.ts';
import { scriptBuildId } from '../scripts/script-build.mjs';
import { daysUntil, formatDate, formatMoney, parseAmount, todayIso } from '../src/lib/format.ts';
import { buildWallet, expiryState, matchesSearch, typeName, voucherLink, balanceParts, balanceSlices, CHART_OTHER } from '../src/lib/vouchers.ts';
import {
  BARCODE_FORMATS,
  barcodeText,
  canEncode,
  defaultFormat,
  groupCode,
  gtinCheckOk,
  isLinear,
  linearFormat,
  toScannerFormat,
  toWriterFormat,
  upcEToUpcA,
} from '../src/lib/barcode.ts';

const TODAY = '2026-12-03';

function type(p: Partial<VoucherType>): VoucherType {
  return {
    id: 't1', name_he: 'גוד פארם', name_en: 'Good Pharm', balance_url: 'https://multipass.co.il/GetBalance', url_per_voucher: false,
    color: '', notes: '', provider_key: '', created_by: '', created_at: '', updated_at: '', deleted: false, ...p,
  };
}
let n = 0;
function voucher(p: Partial<Voucher>): Voucher {
  n++;
  return {
    id: `v${n}`, group_id: 'g1', type_id: 't1', code: `100${n}`, pin: '', balance: 10, original_amount: 10, expiry: '', link: '',
    notes: '', status: 'active', source: 'manual', created_by: '', created_at: '', updated_by: '', updated_at: `2026-01-0${n % 9}`, last_checked_at: '',
    barcode_format: '', ...p,
  };
}

describe('i18n', () => {
  it('has the same keys in Hebrew and English, none empty', () => {
    expect(Object.keys(he).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(he)) expect(v, k).not.toBe('');
  });

  it('interpolates variables', () => {
    expect(translate('en', 'wallet.count', { n: 3 })).toBe('3 vouchers');
    expect(translate('he', 'join.welcome', { name: 'נועה' })).toBe('ברוכים הבאים, נועה!');
  });

  it('maps API errors to friendly messages', () => {
    const t = (k: keyof typeof en, v?: Record<string, string | number>) => translate('en', k, v);
    expect(errorMessage(new ApiError('unauthorized', 'x'), t)).toBe(en['errors.unauthorized']);
    expect(errorMessage(new ApiError('invalid', 'x', { field: 'expiry' }), t)).toBe('Please check: Expires');
    expect(errorMessage(new ApiError('weird', 'x'), t)).toBe(en['errors.server']);
    expect(errorMessage(new Error('boom'), t)).toBe(en['errors.server']);
    expect(errorMessage(new ApiError('forbidden', 'x', { reason: 'self' }), t)).toBe(en['errors.self']);
    expect(errorMessage(new ApiError('invalid', 'x', { field: 'groups', reason: 'last_group' }), t)).toBe(en['errors.last_group']);
    expect(errorMessage(new ApiError('invalid', 'Unknown action'), t)).toBe(en['errors.scriptOutdated']);
    expect(errorMessage(new ApiError('invalid', 'Unknown action.'), t)).toBe(en['errors.invalid']);
  });
});

describe('script update', () => {
  it('is needed when the deployed script differs from the one this app was built with', () => {
    expect(__SCRIPT_BUILD__).toBe(scriptBuildId());
    expect(scriptOutdated({ scriptBuild: scriptBuildId() })).toBe(false);
    expect(scriptOutdated({ scriptBuild: '000000000000' })).toBe(true);
    expect(scriptOutdated({ scriptBuild: '' })).toBe(true);
    expect(scriptOutdated({})).toBe(true);
  });

  it('links to the raw Code.gs on main', () => {
    expect(CODE_GS_URL).toBe('https://raw.githubusercontent.com/Yuvalbublil/Shovarim/main/apps-script/dist/Code.gs');
  });
});

describe('format', () => {
  it('formats and parses', () => {
    expect(formatDate('2029-01-01')).toBe('01/01/2029');
    expect(formatDate('')).toBe('');
    expect(parseAmount('12,5')).toBe(12.5);
    expect(parseAmount(' ')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(formatMoney(20.5, 'en')).toContain('20.50');
    expect(formatMoney(220, 'he')).toContain('220');
    expect(todayIso(new Date(2026, 11, 3))).toBe('2026-12-03');
    expect(daysUntil('2026-12-10', TODAY)).toBe(7);
    expect(daysUntil('2026-11-30', TODAY)).toBe(-3);
  });
});

describe('vouchers', () => {
  it('computes expiry state', () => {
    expect(expiryState({ expiry: '' }, TODAY)).toBe('none');
    expect(expiryState({ expiry: '2026-12-02' }, TODAY)).toBe('expired');
    expect(expiryState({ expiry: '2026-12-03' }, TODAY)).toBe('soon');
    expect(expiryState({ expiry: '2027-01-02' }, TODAY)).toBe('soon');
    expect(expiryState({ expiry: '2027-01-03' }, TODAY)).toBe('ok');
  });

  it('prefers the voucher link over the type link and names by language', () => {
    const t = type({});
    expect(voucherLink(voucher({}), t)).toBe('https://multipass.co.il/GetBalance');
    expect(voucherLink(voucher({ link: 'https://buyme.co.il/x' }), t)).toBe('https://buyme.co.il/x');
    expect(typeName(t, 'he')).toBe('גוד פארם');
    expect(typeName(type({ name_he: '' }), 'he')).toBe('Good Pharm');
    expect(typeName(undefined, 'en')).toBe('?');
  });

  it('searches codes ignoring dashes and spaces, and type names', () => {
    const t = type({});
    const v = voucher({ code: '9376-0000-1111' });
    expect(matchesSearch(v, t, '00001111')).toBe(true);
    expect(matchesSearch(v, t, 'good')).toBe(true);
    expect(matchesSearch(v, t, 'פארם')).toBe(true);
    expect(matchesSearch(v, t, 'buyme')).toBe(false);
  });

  it('builds the wallet: sections by type, totals, inactive at the bottom', () => {
    const t1 = type({ id: 't1' });
    const t2 = type({ id: 't2', name_en: 'Buyme', name_he: 'ביימי' });
    const vs = [
      voucher({ type_id: 't1', balance: 20.5, expiry: '2029-01-01' }),
      voucher({ type_id: 't1', balance: 1.1, expiry: '2026-12-20' }),
      voucher({ type_id: 't1', balance: null }),
      voucher({ type_id: 't1', balance: 0 }),
      voucher({ type_id: 't2', balance: 191 }),
      voucher({ type_id: 't2', balance: 50, status: 'archived' }),
      voucher({ type_id: 't2', balance: 5, status: 'deleted' }),
      voucher({ type_id: 't2', balance: 7, group_id: 'g2' }),
    ];
    const w = buildWallet(vs, [t1, t2], { today: TODAY });
    expect(w.sections.map((s) => s.typeId)).toEqual(['t2', 't1']);
    expect(w.sections[1]).toMatchObject({ total: 21.6, unknown: 1 });
    expect(w.sections[1].vouchers.map((v) => v.balance)).toEqual([1.1, null, 20.5]);
    expect(w.inactive).toHaveLength(2);
    expect(w).toMatchObject({ total: 219.6, activeCount: 5, unknownCount: 1, soonCount: 1 });
    expect(buildWallet(vs, [t1, t2], { groupId: 'g2' }).total).toBe(7);
    expect(buildWallet(vs, [t1, t2], { query: 'buyme' }).sections).toHaveLength(1);
  });

  it('splits the balance by type for the pie chart, folding the smallest into an Other that opens', () => {
    const types = Array.from({ length: 10 }, (_, i) => type({ id: `t${i}` }));
    const vs = types.map((ty, i) => voucher({ type_id: ty.id, balance: (i + 1) * 10 }));
    vs.push(voucher({ type_id: 't0', balance: null }), voucher({ type_id: 't1', balance: 0 }));
    const parts = balanceParts(buildWallet(vs, types, { today: TODAY }).sections);
    expect(parts.map((p) => p.typeId)).toEqual(['t9', 't8', 't7', 't6', 't5', 't4', 't3', 't2', 't1', 't0']);
    const slices = balanceSlices(parts);
    expect(slices.map((s) => s.typeId)).toEqual(['t9', 't8', 't7', 't6', 't5', 't4', 't3', '']);
    expect(slices.at(-1)).toMatchObject({ total: 60, color: CHART_OTHER });
    expect(slices.at(-1)!.rest.map((p) => p.typeId)).toEqual(['t2', 't1', 't0']);
    expect(slices.reduce((n, s) => n + s.share, 0)).toBeCloseTo(1);
    expect(new Set(slices.map((s) => s.color)).size).toBe(8);
    // Opening Other: its types, each its own slice.
    const inner = balanceSlices(slices.at(-1)!.rest);
    expect(inner.map((s) => [s.typeId, Math.round(s.share * 100)])).toEqual([['t2', 50], ['t1', 33], ['t0', 17]]);
    expect(balanceSlices(balanceParts(buildWallet([voucher({ balance: 0 })], types).sections))).toEqual([]);
  });

  it('sorts a type: expiring soon, unknown balance, least credit, then oldest bought', () => {
    const t1 = type({ id: 't1' });
    const vs = [
      voucher({ id: 'full-new', type_id: 't1', balance: 300, notes: 'חבר · … · נרכש 17/04/2026', created_at: '2026-12-04T06:00:00Z' }),
      voucher({ id: 'full-old', type_id: 't1', balance: 300, notes: 'חבר · … · נרכש 08/05/2025', created_at: '2026-12-04T07:00:00Z' }),
      voucher({ id: 'manual', type_id: 't1', balance: 300, notes: '', created_at: '2026-01-10T07:00:00Z' }),
      voucher({ id: 'little', type_id: 't1', balance: 20, expiry: '2029-01-01' }),
      voucher({ id: 'unknown', type_id: 't1', balance: null }),
      voucher({ id: 'soon', type_id: 't1', balance: 300, expiry: '2026-12-20' }),
      voucher({ id: 'expired', type_id: 't1', balance: 300, expiry: '2026-01-01' }),
    ];
    const w = buildWallet(vs, [t1], { today: TODAY });
    expect(w.sections[0].vouchers.map((v) => v.id)).toEqual(['expired', 'soon', 'unknown', 'little', 'full-old', 'manual', 'full-new']);
  });
});

describe('barcode at the register', () => {
  const v = (code: string, barcode_format = '', link = '') => ({ code, barcode_format, link });

  it('checks EAN / UPC check digits', () => {
    expect(gtinCheckOk('4006381333931')).toBe(true); // EAN-13
    expect(gtinCheckOk('4006381333932')).toBe(false);
    expect(gtinCheckOk('96385074')).toBe(true); // EAN-8
    expect(gtinCheckOk('036000291452')).toBe(true); // UPC-A
    expect(gtinCheckOk('036000291453')).toBe(false);
    expect(gtinCheckOk('12a4')).toBe(false);
    expect(upcEToUpcA('01234565')).toBe('012345000065');
    expect(canEncode('UPCE', '01234565')).toBe(true);
    expect(canEncode('UPCE', '01234566')).toBe(false);
  });

  it('maps scanner names to writer names', () => {
    expect(toWriterFormat('ean_13')).toBe('EAN13');
    expect(toWriterFormat('QR_CODE')).toBe('QRCode');
    expect(toWriterFormat('aztec')).toBe('Aztec');
    expect(toWriterFormat('maxicode')).toBeNull();
    expect(toWriterFormat('')).toBeNull();
    expect(toWriterFormat(undefined)).toBeNull();
    expect(toScannerFormat('Code128')).toBe('code_128');
    expect(toScannerFormat('QRCode')).toBe('qr_code');
    expect(BARCODE_FORMATS).toEqual(['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code', 'data_matrix', 'pdf417', 'aztec']);
    expect(isLinear('EAN13')).toBe(true);
    expect(isLinear('Code128')).toBe(true);
    expect(isLinear('QRCode')).toBe(false);
    expect(isLinear('PDF417')).toBe(false);
  });

  it('picks a format from the shape of the code', () => {
    expect(defaultFormat(v('4006381333931'))).toBe('EAN13');
    expect(defaultFormat(v('4006381333932'))).toBe('Code128'); // bad check digit
    expect(defaultFormat(v('96385074'))).toBe('EAN8');
    expect(defaultFormat(v('036000291452'))).toBe('UPCA');
    expect(defaultFormat(v('120000000-0001'))).toBe('Code128');
    expect(defaultFormat(v('ABC 123'))).toBe('Code128');
    expect(defaultFormat(v('שובר-1'))).toBe('QRCode'); // not ASCII: no bars
    expect(defaultFormat(v('', '', ''))).toBeNull();
  });

  it('respects the stored format when it fits the code', () => {
    expect(defaultFormat(v('4006381333931', 'qr_code'))).toBe('QRCode');
    expect(defaultFormat(v('4006381333931', 'code_128'))).toBe('Code128');
    expect(defaultFormat(v('1234', 'itf'))).toBe('ITF');
    expect(defaultFormat(v('123', 'itf'))).toBe('Code128'); // ITF needs an even number of digits
    expect(defaultFormat(v('4006381333932', 'ean_13'))).toBe('Code128');
    expect(defaultFormat(v('4006381333931', 'nonsense'))).toBe('EAN13');
    expect(defaultFormat(v('A12B', 'codabar'))).toBe('Codabar');
  });

  it('shows a QR of the link when there is no code', () => {
    expect(defaultFormat(v('', '', 'https://buyme.co.il/x'))).toBe('QRCode');
    expect(defaultFormat(v('', 'ean_13', 'https://buyme.co.il/x'))).toBe('QRCode');
    expect(barcodeText(v('', '', ' https://buyme.co.il/x '))).toBe('https://buyme.co.il/x');
    expect(linearFormat(v('', '', 'https://buyme.co.il/x'))).toBeNull();
    expect(barcodeText(v('1234 5678', '', 'https://x'))).toBe('12345678');
  });

  it('chooses the bars for the Barcode option', () => {
    expect(linearFormat(v('4006381333931', 'qr_code'))).toBe('EAN13');
    expect(linearFormat(v('4006381333931', 'code_128'))).toBe('Code128');
    expect(linearFormat(v('1234', 'data_matrix'))).toBe('Code128');
    expect(linearFormat(v('שובר'))).toBeNull();
  });

  it('groups 16-digit card numbers by four', () => {
    expect(groupCode('9376000000000001')).toBe('9376 0000 0000 0001');
    expect(groupCode('9376-0000-0000-0001')).toBe('9376 0000 0000 0001');
    expect(groupCode('4006381333931')).toBe('4006381333931');
    expect(groupCode('ABCD1234ABCD1234')).toBe('ABCD1234ABCD1234');
  });
});

describe('invite links', () => {
  const token = 'a'.repeat(64);
  const api = 'https://script.google.com/macros/s/AKfy123/exec';

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses full links and bare query strings', () => {
    const link = `https://yuvalbublil.github.io/Shovarim/#/join?api=${encodeURIComponent(api)}&t=${token}`;
    expect(parseInvite(link)).toEqual({ apiUrl: api, token });
    expect(parseInvite(`api=${encodeURIComponent('/fake-api/exec')}&t=${token}`)).toEqual({ apiUrl: '/fake-api/exec', token });
  });

  it('rejects foreign servers and short tokens', () => {
    expect(parseInvite(`?api=${encodeURIComponent('https://evil.example/exec')}&t=${token}`)).toBeNull();
    expect(parseInvite(`?api=${encodeURIComponent(api)}&t=short`)).toBeNull();
    expect(isAllowedApiUrl('https://script.google.com.evil.io/x/exec')).toBe(false);
    expect(isAllowedApiUrl('//evil.example/exec')).toBe(false);
    expect(isAllowedApiUrl('//evil-host/exec')).toBe(false);
  });

  it('builds links on the device that parseInvite reads back', () => {
    vi.stubGlobal('location', { origin: 'https://example.github.io', pathname: '/shovarim/', hash: '#/people' });
    const link = buildInviteLink(api, token);
    expect(link).toBe(`https://example.github.io/shovarim/#/join?api=${encodeURIComponent(api)}&t=${token}`);
    expect(parseInvite(link)).toEqual({ apiUrl: api, token });
    expect(parseInvite(buildInviteLink('/fake-api/exec', token))).toEqual({ apiUrl: '/fake-api/exec', token });
  });
});

describe('monthly purchases', async () => {
  const { goalName, goalRows, showReminder } = await import('../src/lib/monthly.ts');
  const gp = type({ id: 't1', name_he: 'גוד פארם', name_en: 'Good Pharm' });
  const rl = type({ id: 't2', name_he: 'רמי לוי', name_en: 'Rami Levy' });
  const cf = type({ id: 't3', name_he: 'קרפור', name_en: 'Carrefour' });
  const goal = (id: string, type_ids: string, count: number, label = '') => ({
    id, label, type_ids, count, created_by: '', created_at: '', updated_at: '', deleted: false,
  });
  const goals = [goal('g1', 't1', 2), goal('g2', 't2,t3', 1)];
  const monthly = (in_window: boolean, bought: number[]) => ({
    month: '2026-12', today: '2026-12-26', days_left: 5, in_window, complete: false, email_on: false, email_sent: false, checked_at: '',
    progress: [{ goal_id: 'g1', bought: bought[0], count: 2 }, { goal_id: 'g2', bought: bought[1], count: 1 }],
  });

  it('names a goal by its label or its types', () => {
    expect(goalName(goals[1], [gp, rl, cf], 'he')).toBe('רמי לוי / קרפור');
    expect(goalName(goals[1], [gp, rl, cf], 'en')).toBe('Rami Levy / Carrefour');
    expect(goalName(goal('g3', 't1', 1, 'Pharmacy'), [gp], 'en')).toBe('Pharmacy');
  });

  it('shows the reminder only in the last week while something is missing', () => {
    const types = [gp, rl, cf];
    expect(showReminder(monthly(true, [1, 0]), goalRows(goals, monthly(true, [1, 0]), types, 'en'))).toBe(true);
    expect(showReminder(monthly(false, [1, 0]), goalRows(goals, monthly(false, [1, 0]), types, 'en'))).toBe(false);
    expect(showReminder(monthly(true, [2, 1]), goalRows(goals, monthly(true, [2, 1]), types, 'en'))).toBe(false);
    expect(showReminder(null, [])).toBe(false);
  });
});
