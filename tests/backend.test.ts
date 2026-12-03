import { beforeEach, describe, expect, it } from 'vitest';
import { addMember, createGas, type Gas } from '../dev/fake-gas.ts';
import { createSeededGas, DEV_TOKENS } from '../dev/seed.ts';

const ADMIN = 'admin-token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const MEMBER = 'member-token-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const OUTSIDER = 'outsider-token-cccccccccccccccccccccccccccccccccc';

let gas: Gas;
let home: { id: string };
let other: { id: string };
let typeId: string;

function call(token: string, action: string, payload: Record<string, unknown> = {}) {
  return gas.post({ token, action, payload });
}
function ok(token: string, action: string, payload: Record<string, unknown> = {}) {
  const res = call(token, action, payload);
  if (!res.ok) throw new Error(`${action}: ${JSON.stringify(res.error)}`);
  return res.data;
}
function sheet(name: string) {
  return gas.ss.getSheetByName(name)!;
}

beforeEach(() => {
  gas = createGas();
  gas.g.setup_ensureTabs();
  home = gas.g.groups_create('בית');
  other = gas.g.groups_create('Other family');
  addMember(gas, { name: 'Admin', role: 'admin', groups: [home.id], token: ADMIN });
  addMember(gas, { name: 'Member', groups: [home.id], token: MEMBER });
  addMember(gas, { name: 'Outsider', groups: [other.id], token: OUTSIDER });
  typeId = ok(ADMIN, 'addType', { name_he: 'גוד פארם', name_en: 'Good Pharm', balance_url: 'https://multipass.co.il/GetBalance' }).type.id;
});

describe('setup', () => {
  it('creates every tab with headers and plain-text formats, idempotently', () => {
    gas.g.setup_ensureTabs();
    for (const tab of ['Types', 'Groups', 'Members', 'Vouchers', 'History']) {
      const sh = sheet(tab);
      const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      expect(header).toEqual(gas.g.SCHEMA[tab].map((c: string[]) => c[0]));
    }
    const vouchers = sheet('Vouchers');
    const codeCol = gas.g.SCHEMA.Vouchers.findIndex((c: string[]) => c[0] === 'code') + 1;
    expect(vouchers.getRange(500, codeCol).getNumberFormats()[0][0]).toBe('@');
  });

  it('adds missing columns without touching existing data', () => {
    const sh = sheet('Groups');
    sh.rows[0].pop(); // remove "created_at" header
    sh.rows.forEach((r) => (r.length = 2));
    gas.g.setup_ensureTabs();
    expect(sh.getRange(1, 1, 1, 3).getValues()[0]).toEqual(['id', 'name', 'created_at']);
    expect(sh.dump()[0].name).toBe('בית');
  });
});

describe('auth', () => {
  it('rejects missing, wrong and revoked tokens', () => {
    expect(call('', 'bootstrap').error.code).toBe('unauthorized');
    expect(call('x'.repeat(40), 'bootstrap').error.code).toBe('unauthorized');
    const member = gas.g.members_findActiveByName('Member')[0];
    gas.g.members_revoke(member);
    expect(call(MEMBER, 'bootstrap').error.code).toBe('unauthorized');
    expect(call(ADMIN, 'bootstrap').ok).toBe(true);
  });

  it('never stores the token itself, only its hash', () => {
    const { token } = gas.g.members_create('Noa', 'member', [home.id]);
    expect(JSON.stringify(sheet('Members').rows)).not.toContain(token);
    expect(ok(token, 'bootstrap').me.name).toBe('Noa');
  });

  it('builds invite links from the script properties', () => {
    gas.props.set('APP_URL', 'https://example.github.io/shovarim');
    gas.props.set('API_URL', 'https://script.google.com/macros/s/ABC/exec');
    expect(gas.g.members_inviteLink('tok123')).toBe(
      'https://example.github.io/shovarim/#/join?api=https%3A%2F%2Fscript.google.com%2Fmacros%2Fs%2FABC%2Fexec&t=tok123',
    );
  });

  it('rejects unknown actions and bad JSON', () => {
    expect(call(ADMIN, 'dropEverything').error.code).toBe('invalid');
    expect(JSON.parse(gas.postRaw('{nope')).error.code).toBe('invalid');
    expect(gas.get().data.app).toBe('shovarim');
  });
});

describe('vouchers', () => {
  it('keeps long codes exact and never turns input into formulas', () => {
    const a = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '9376000000000017', balance: 10 }).voucher;
    const b = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '=IMPORTXML("http://evil")', balance: 5 }).voucher;
    const c = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '0012345', balance: 5, notes: '=1+1' }).voucher;
    const rows = sheet('Vouchers').dump();
    expect(rows.find((r) => r.id === a.id)!.code).toBe('9376000000000017');
    expect(rows.find((r) => r.id === b.id)!.code).toBe('=IMPORTXML("http://evil")');
    expect(rows.find((r) => r.id === c.id)!.code).toBe('0012345');
    expect(rows.find((r) => r.id === c.id)!.notes).toBe('=1+1');
    const codes = ok(ADMIN, 'bootstrap').vouchers.map((v: any) => v.code);
    expect(codes).toEqual(['9376000000000017', '=IMPORTXML("http://evil")', '0012345']);
  });

  it('adds to the first group by default and logs creation', () => {
    const res = ok(MEMBER, 'addVoucher', { type_id: typeId, code: ' 111 ', balance: '20,5', expiry: '1/1/29' });
    expect(res.voucher).toMatchObject({ group_id: home.id, code: '111', balance: 20.5, original_amount: 20.5, expiry: '2029-01-01', status: 'active' });
    expect(res.history[0]).toMatchObject({ kind: 'create', amount: 20.5, balance_after: 20.5 });
  });

  it('allows unknown balance', () => {
    const v = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '222', balance: '' }).voucher;
    expect(v.balance).toBeNull();
    expect(ok(ADMIN, 'bootstrap').vouchers[0].balance).toBeNull();
  });

  it('validates input', () => {
    expect(call(ADMIN, 'addVoucher', { type_id: typeId, code: '' }).error.details.field).toBe('code');
    expect(call(ADMIN, 'addVoucher', { type_id: typeId, code: '1', balance: -5 }).error.details.reason).toBe('negative');
    expect(call(ADMIN, 'addVoucher', { type_id: typeId, code: '1', expiry: '31/2/27' }).error.details.field).toBe('expiry');
    expect(call(ADMIN, 'addVoucher', { type_id: typeId, code: '1', link: 'javascript:alert(1)' }).error.details.field).toBe('link');
    expect(call(ADMIN, 'addVoucher', { type_id: 'nope', code: '1' }).error.code).toBe('not_found');
  });

  it('detects duplicate codes in the same group unless confirmed', () => {
    ok(ADMIN, 'addVoucher', { type_id: typeId, code: '9376-0000-1111-2222' });
    const dup = call(MEMBER, 'addVoucher', { type_id: typeId, code: '9376 0000 1111 2222' });
    expect(dup.error.code).toBe('duplicate');
    expect(call(MEMBER, 'addVoucher', { type_id: typeId, code: '9376 0000 1111 2222', allowDuplicate: true }).ok).toBe(true);
    // Another group, or another type, may hold the same code.
    expect(call(OUTSIDER, 'addVoucher', { type_id: typeId, code: '9376-0000-1111-2222' }).ok).toBe(true);
    const otherType = ok(ADMIN, 'addType', { name_en: 'Buyme' }).type.id;
    expect(call(MEMBER, 'addVoucher', { type_id: otherType, code: '9376-0000-1111-2222' }).ok).toBe(true);
  });

  it('uses an amount: computes the balance on the server and logs it', () => {
    const id = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '333', balance: 100 }).voucher.id;
    const res = ok(MEMBER, 'useVoucher', { id, amount: 35.3, date: '2026-11-30', note: 'groceries' });
    expect(res.voucher.balance).toBe(64.7);
    expect(res.history[0]).toMatchObject({ kind: 'use', amount: -35.3, balance_after: 64.7, date: '2026-11-30', note: 'groceries' });
    ok(ADMIN, 'useVoucher', { id, amount: 64.7 });
    expect(ok(ADMIN, 'bootstrap').vouchers[0].balance).toBe(0);
    expect(ok(ADMIN, 'bootstrap').history.filter((h: any) => h.voucher_id === id)).toHaveLength(3);
  });

  it('refuses to use more than the balance, or with an unknown balance', () => {
    const id = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '444', balance: 10 }).voucher.id;
    const res = call(ADMIN, 'useVoucher', { id, amount: 10.01 });
    expect(res.error).toMatchObject({ code: 'exceeds_balance', details: { balance: 10 } });
    expect(call(ADMIN, 'useVoucher', { id, amount: 0 }).error.code).toBe('invalid');
    const unknown = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '555' }).voucher.id;
    expect(call(ADMIN, 'useVoucher', { id: unknown, amount: 1 }).error.code).toBe('unknown_balance');
  });

  it('overrides the balance ("balance left") and records the difference', () => {
    const id = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '666', balance: 100 }).voucher.id;
    const res = ok(ADMIN, 'setBalance', { id, balance: 42.5, note: 'forgot to log' });
    expect(res.voucher.balance).toBe(42.5);
    expect(res.history[0]).toMatchObject({ kind: 'set_balance', amount: -57.5, balance_after: 42.5 });
    const unknown = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '777' }).voucher.id;
    expect(ok(ADMIN, 'setBalance', { id: unknown, balance: 30 }).history[0]).toMatchObject({ amount: null, balance_after: 30 });
  });

  it('edits only allowed fields and logs what changed', () => {
    const id = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '888', balance: 10 }).voucher.id;
    const res = ok(ADMIN, 'updateVoucher', { id, patch: { notes: 'hi', expiry: '2030-01-01', balance: 999, status: 'deleted' } });
    expect(res.voucher).toMatchObject({ notes: 'hi', expiry: '2030-01-01', balance: 10, status: 'active' });
    expect(res.history[0]).toMatchObject({ kind: 'edit', note: 'expiry, notes' });
    expect(ok(ADMIN, 'updateVoucher', { id, patch: { notes: 'hi' } }).history).toEqual([]);
  });

  it('archives, restores and soft-deletes', () => {
    const id = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '999', balance: 0 }).voucher.id;
    expect(ok(ADMIN, 'archiveVoucher', { id }).voucher.status).toBe('archived');
    expect(ok(ADMIN, 'archiveVoucher', { id, archived: false }).voucher.status).toBe('active');
    ok(ADMIN, 'deleteVoucher', { id });
    expect(ok(ADMIN, 'bootstrap').vouchers).toEqual([]);
    expect(sheet('Vouchers').dump()[0].status).toBe('deleted');
    expect(call(ADMIN, 'useVoucher', { id, amount: 1 }).error.code).toBe('not_found');
  });

  it('reads values typed by hand in the sheet', () => {
    const id = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '1010', balance: 10 }).voucher.id;
    const sh = sheet('Vouchers');
    const cols = gas.g.SCHEMA.Vouchers.map((c: string[]) => c[0]);
    const row = sh.rows.findIndex((r) => r[0] === id);
    sh.rows[row][cols.indexOf('balance')] = '200'; // text in a number column
    sh.rows[row][cols.indexOf('expiry')] = '5/10/30'; // Israeli date format
    sh.rows[row][cols.indexOf('code')] = 1010; // number in a text column
    const v = ok(ADMIN, 'bootstrap').vouchers[0];
    expect(v).toMatchObject({ balance: 200, expiry: '2030-10-05', code: '1010' });
  });

  it('works with rows imported into the sheet before anyone was invited', () => {
    // The same shape the one-time import from the old sheet wrote: no creator, no member on the
    // history rows, source "import", blank balance = unknown. Codes here are made up.
    gas = createGas();
    gas.g.setup_ensureTabs();
    const put = (tab: string, rows: unknown[][]) => {
      const sh = sheet(tab);
      sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows as any);
    };
    const at = '2026-12-03T07:32:06.000Z';
    put('Types', [['t_000000000001', '', 'Gift', '', true, '#db2777', '', '', '', at, at, false]]);
    put('Groups', [['g_000000000001', 'בית', at]]);
    put('Vouchers', [
      ['v_000000000001', 'g_000000000001', 't_000000000001', '9999000011112222', '', 191, '', '', '', '', 'active', 'import', '', at, '', at, ''],
      ['v_000000000002', 'g_000000000001', 't_000000000001', '1234-5678', '', '', '', '2029-01-01', 'https://example.com/g/1', '', 'active', 'import', '', at, '', at, ''],
    ]);
    put('History', [['h_000000000001', 'v_000000000001', 'create', 191, 191, '2026-12-03', 'import', '', at]]);

    // Shovarim ▸ Invite member…: the first member becomes admin of the existing group.
    const { token } = gas.g.members_create('Owner', 'admin', ['g_000000000001']);
    const boot = ok(token, 'bootstrap');
    expect(boot.groups.map((g: any) => g.name)).toEqual(['בית']);
    expect(boot.types[0]).toMatchObject({ name_en: 'Gift', url_per_voucher: true, deleted: false });
    expect(boot.vouchers).toHaveLength(2);
    expect(boot.vouchers[0]).toMatchObject({ code: '9999000011112222', balance: 191, source: 'import', created_by: '' });
    expect(boot.vouchers[1]).toMatchObject({ balance: null, expiry: '2029-01-01' });
    expect(boot.history).toHaveLength(1);

    expect(ok(token, 'useVoucher', { id: 'v_000000000001', amount: 41 }).voucher.balance).toBe(150);
    expect(ok(token, 'setBalance', { id: 'v_000000000002', balance: 50 }).voucher.balance).toBe(50);
    expect(call(token, 'addVoucher', { type_id: 't_000000000001', code: '9999 0000 1111 2222' }).error.code).toBe('duplicate');
  });
});

describe('groups isolation', () => {
  it('shows each member only their groups', () => {
    ok(ADMIN, 'addVoucher', { type_id: typeId, code: 'H1', balance: 1 });
    ok(OUTSIDER, 'addVoucher', { type_id: typeId, code: 'O1', balance: 1 });
    expect(ok(MEMBER, 'bootstrap').vouchers.map((v: any) => v.code)).toEqual(['H1']);
    const boot = ok(OUTSIDER, 'bootstrap');
    expect(boot.vouchers.map((v: any) => v.code)).toEqual(['O1']);
    expect(boot.groups.map((g: any) => g.name)).toEqual(['Other family']);
    expect(boot.members.map((m: any) => m.name)).toEqual(['Outsider']);
    expect(JSON.stringify(boot)).not.toContain('token_hash');
  });

  it('blocks reading or changing another group\'s vouchers', () => {
    const id = ok(ADMIN, 'addVoucher', { type_id: typeId, code: 'H2', balance: 50 }).voucher.id;
    for (const [action, payload] of [
      ['useVoucher', { id, amount: 1 }],
      ['setBalance', { id, balance: 0 }],
      ['updateVoucher', { id, patch: { notes: 'x' } }],
      ['archiveVoucher', { id }],
      ['deleteVoucher', { id }],
    ] as const) {
      expect(call(OUTSIDER, action, payload).error.code).toBe('not_found');
    }
    expect(call(OUTSIDER, 'addVoucher', { group_id: home.id, type_id: typeId, code: 'X' }).error.code).toBe('forbidden');
    expect(call(ADMIN, 'updateVoucher', { id, patch: { group_id: other.id } }).error.code).toBe('forbidden');
    expect(ok(ADMIN, 'bootstrap').vouchers[0].balance).toBe(50);
  });
});

describe('types catalog', () => {
  it('lets anyone add a type but not a duplicate name', () => {
    const t = ok(MEMBER, 'addType', { name_en: 'Carrefour', balance_url: 'https://example.com', color: '#123abc' }).type;
    expect(t).toMatchObject({ name_en: 'Carrefour', url_per_voucher: false, deleted: false });
    expect(call(OUTSIDER, 'addType', { name_he: '  carrefour ' }).error.code).toBe('duplicate');
    expect(call(MEMBER, 'addType', { name_he: '' }).error.code).toBe('invalid');
    expect(call(MEMBER, 'addType', { name_he: 'x', color: 'red' }).error.code).toBe('invalid');
  });

  it('lets only admins edit or delete types; deleted types stay for display', () => {
    expect(call(MEMBER, 'updateType', { id: typeId, patch: { name_en: 'GP' } }).error.code).toBe('forbidden');
    expect(call(MEMBER, 'deleteType', { id: typeId }).error.code).toBe('forbidden');
    expect(ok(ADMIN, 'updateType', { id: typeId, patch: { name_en: 'GP', url_per_voucher: true } }).type).toMatchObject({
      name_en: 'GP',
      name_he: 'גוד פארם',
      url_per_voucher: true,
    });
    ok(ADMIN, 'deleteType', { id: typeId });
    expect(ok(MEMBER, 'bootstrap').types[0].deleted).toBe(true);
    expect(call(MEMBER, 'addVoucher', { type_id: typeId, code: '1' }).error.code).toBe('not_found');
  });
});

describe('dates', () => {
  it('normalizes the formats used in the old sheet', () => {
    const n = gas.g.util_normalizeDate;
    expect(n('1/1/29')).toBe('2029-01-01');
    expect(n('30/6/27')).toBe('2027-06-30');
    expect(n('4.10.2026')).toBe('2026-10-04');
    expect(n('2026-12-03')).toBe('2026-12-03');
    expect(n('31/2/27')).toBeNull();
    expect(n('soon')).toBeNull();
    expect(n('')).toBe('');
    expect(n(new Date('2026-12-03T22:30:00Z'))).toBe('2026-12-04'); // Asia/Jerusalem
  });
});

describe('dev seed', () => {
  it('builds a consistent demo dataset', () => {
    const seeded = createSeededGas();
    const res = seeded.post({ token: DEV_TOKENS.admin, action: 'bootstrap', payload: {} });
    expect(res.ok).toBe(true);
    expect(res.data.types).toHaveLength(5);
    expect(res.data.vouchers.length).toBeGreaterThan(5);
    expect(res.data.vouchers.every((v: any) => v.group_id === res.data.me.groups[0])).toBe(true);
    const noa = seeded.post({ token: DEV_TOKENS.member, action: 'bootstrap', payload: {} }).data;
    expect(noa.groups).toHaveLength(2);
  });
});
