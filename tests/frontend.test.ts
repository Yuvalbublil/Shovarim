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
import { buildWallet, expiryState, matchesSearch, typeName, voucherLink } from '../src/lib/vouchers.ts';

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
    notes: '', status: 'active', source: 'manual', created_by: '', created_at: '', updated_by: '', updated_at: `2026-01-0${n % 9}`, last_checked_at: '', ...p,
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
    expect(w.sections[1].vouchers.map((v) => v.balance)).toEqual([1.1, 20.5, null]);
    expect(w.inactive).toHaveLength(2);
    expect(w).toMatchObject({ total: 219.6, activeCount: 5, unknownCount: 1, soonCount: 1 });
    expect(buildWallet(vs, [t1, t2], { groupId: 'g2' }).total).toBe(7);
    expect(buildWallet(vs, [t1, t2], { query: 'buyme' }).sections).toHaveLength(1);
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
