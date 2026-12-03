import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { addMember, createGas, type Gas } from '../dev/fake-gas.ts';
import { createSeededGas, DEV_TOKENS } from '../dev/seed.ts';
import { fakeScriptBuild } from '../dev/vite-fake-api.ts';
import { scriptBuildId } from '../scripts/script-build.mjs';

const ADMIN = 'admin-token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const MEMBER = 'member-token-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const OUTSIDER = 'outsider-token-cccccccccccccccccccccccccccccccccc';

let gas: Gas;
let home: { id: string };
let other: { id: string };
let typeId: string;
let ids: { admin: string; member: string; outsider: string };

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
  ids = {
    admin: addMember(gas, { name: 'Admin', role: 'admin', groups: [home.id], token: ADMIN }).id,
    member: addMember(gas, { name: 'Member', groups: [home.id], token: MEMBER }).id,
    outsider: addMember(gas, { name: 'Outsider', groups: [other.id], token: OUTSIDER }).id,
  };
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

  it('saves the barcode format on add and update; unknown formats become automatic', () => {
    const add = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '4006381333931', barcode_format: 'ean_13' });
    expect(add.voucher.barcode_format).toBe('ean_13');
    expect(sheet('Vouchers').dump()[0].barcode_format).toBe('ean_13');
    expect(ok(ADMIN, 'addVoucher', { type_id: typeId, code: '1', barcode_format: 'EAN_8 ' }).voucher.barcode_format).toBe('ean_8');
    expect(ok(ADMIN, 'addVoucher', { type_id: typeId, code: '2', barcode_format: 'maxicode' }).voucher.barcode_format).toBe('');
    expect(ok(ADMIN, 'addVoucher', { type_id: typeId, code: '3' }).voucher.barcode_format).toBe('');

    const id = add.voucher.id;
    // Choosing how to show the code is not an edit: saved, but no history entry and no "updated" stamp.
    const res = ok(ADMIN, 'updateVoucher', { id, patch: { barcode_format: 'qr_code' } });
    expect(res.voucher).toMatchObject({ barcode_format: 'qr_code', updated_at: add.voucher.updated_at });
    expect(res.history).toEqual([]);
    expect(ok(ADMIN, 'bootstrap').vouchers.find((v: { id: string }) => v.id === id).barcode_format).toBe('qr_code');
    expect(ok(ADMIN, 'updateVoucher', { id, patch: { barcode_format: '<script>' } }).voucher.barcode_format).toBe('');
    // Together with other fields it is part of a normal edit.
    const edit = ok(ADMIN, 'updateVoucher', { id, patch: { notes: 'x', barcode_format: 'code_128' } });
    expect(edit.voucher.barcode_format).toBe('code_128');
    expect(edit.history[0]).toMatchObject({ kind: 'edit', note: 'notes, barcode_format' });
  });

  it('treats a sheet without the barcode_format column (Setup not run yet) as automatic', () => {
    const sh = sheet('Vouchers');
    sh.rows[0].pop(); // the last column, barcode_format
    const id = ok(ADMIN, 'addVoucher', { type_id: typeId, code: '123', barcode_format: 'qr_code' }).voucher.id;
    expect(sh.dump()[0]).not.toHaveProperty('barcode_format');
    expect(ok(ADMIN, 'bootstrap').vouchers[0].barcode_format).toBeUndefined();
    // The edit form always sends the (empty) format: that is no change.
    expect(ok(ADMIN, 'updateVoucher', { id, patch: { code: '123', barcode_format: '' } }).history).toEqual([]);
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

describe('people (admins manage members in the app)', () => {
  const names = (list: any[]) => list.map((m) => m.name);
  const member = (id: string) => sheet('Members').dump().find((m) => m.id === id)!;

  it('is for admins only', () => {
    const before = JSON.stringify(sheet('Members').rows);
    for (const [action, payload] of [
      ['listMembers', {}],
      ['inviteMember', { name: 'Noa', group_id: home.id }],
      ['newMemberLink', { id: ids.admin }],
      ['revokeMember', { id: ids.admin }],
      ['setMemberGroups', { id: ids.admin, remove: [home.id] }],
    ] as const) {
      expect(call(MEMBER, action, payload).error.code, action).toBe('forbidden');
    }
    expect(JSON.stringify(sheet('Members').rows)).toBe(before);
  });

  it('lists the members who share a group, revoked ones included', () => {
    gas.g.members_revoke(gas.g.members_findActiveByName('Member')[0]);
    const res = ok(ADMIN, 'listMembers');
    expect(names(res.members)).toEqual(['Admin', 'Member']);
    expect(res.members[1]).toEqual({
      id: ids.member,
      name: 'Member',
      role: 'member',
      groups: [home.id],
      active: false,
      created_at: expect.any(String),
    });
    expect(res.groups).toEqual([{ id: home.id, name: 'בית', created_at: expect.any(String) }]);
  });

  it("treats members outside the admin's groups as not found", () => {
    for (const [action, payload] of [
      ['newMemberLink', { id: ids.outsider }],
      ['revokeMember', { id: ids.outsider }],
      ['setMemberGroups', { id: ids.outsider, add: [home.id] }],
      ['newMemberLink', { id: 'm_nope' }],
    ] as const) {
      expect(call(ADMIN, action, payload).error.code, action).toBe('not_found');
    }
    expect(ok(OUTSIDER, 'bootstrap').me.groups).toEqual([other.id]);
  });

  it("invites into one of the admin's groups", () => {
    const res = ok(ADMIN, 'inviteMember', { name: ' Noa ', group_id: home.id });
    expect(res.member).toMatchObject({ name: 'Noa', role: 'member', groups: [home.id], active: true });
    expect(res.group).toMatchObject({ id: home.id, name: 'בית' });
    expect(res.token).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(sheet('Members').rows)).not.toContain(res.token);
    const boot = ok(res.token, 'bootstrap');
    expect(boot.me).toMatchObject({ name: 'Noa', role: 'member', groups: [home.id] });
    expect(names(boot.members)).toEqual(['Admin', 'Member', 'Noa']);
    expect(ok(ADMIN, 'inviteMember', { name: 'Dana', group_id: home.id, admin: true }).member.role).toBe('admin');

    expect(call(ADMIN, 'inviteMember', { name: '', group_id: home.id }).error.details).toEqual({ field: 'name', reason: 'required' });
    expect(call(ADMIN, 'inviteMember', { name: 'x'.repeat(81), group_id: home.id }).error.details.reason).toBe('too_long');
    expect(call(ADMIN, 'inviteMember', { name: 'Noa' }).error.code).toBe('invalid');
    expect(call(ADMIN, 'inviteMember', { name: 'Noa', group_id: home.id, new_group_name: 'X' }).error.code).toBe('invalid');
    expect(call(ADMIN, 'inviteMember', { name: 'Noa', group_id: other.id }).error.code).toBe('forbidden');
  });

  it('invites into a new group and adds the admin to it', () => {
    // "Other family" exists, but it is the outsider's: a group of another family is never reused.
    const res = ok(ADMIN, 'inviteMember', { name: 'Dana', new_group_name: 'Other family' });
    expect(res.group.id).not.toBe(other.id);
    expect(res.member.groups).toEqual([res.group.id]);
    expect(member(ids.admin).groups).toBe(`${home.id},${res.group.id}`);

    const dana = ok(res.token, 'bootstrap');
    expect(dana.groups).toEqual([res.group]);
    expect(names(dana.members)).toEqual(['Admin', 'Dana']);
    expect(ok(ADMIN, 'bootstrap').groups.map((g: any) => g.id)).toEqual([home.id, res.group.id]);
    expect(ok(OUTSIDER, 'bootstrap').groups.map((g: any) => g.id)).toEqual([other.id]);

    // The same name again uses the admin's group instead of making another one.
    const groupsBefore = sheet('Groups').dump().length;
    const again = ok(ADMIN, 'inviteMember', { name: 'Yoni', new_group_name: ' other FAMILY ' });
    expect(again.group.id).toBe(res.group.id);
    expect(sheet('Groups').dump()).toHaveLength(groupsBefore);
    expect(names(ok(ADMIN, 'listMembers').members)).toEqual(['Admin', 'Member', 'Dana', 'Yoni']);
  });

  it('newMemberLink replaces the link and restores a revoked member', () => {
    const invited = ok(ADMIN, 'inviteMember', { name: 'Noa', group_id: home.id });
    const id = invited.member.id;
    const first = ok(ADMIN, 'newMemberLink', { id });
    expect(first.token).not.toBe(invited.token);
    expect(call(invited.token, 'bootstrap').error.code).toBe('unauthorized');
    expect(ok(first.token, 'bootstrap').me.name).toBe('Noa');

    ok(ADMIN, 'revokeMember', { id });
    expect(call(first.token, 'bootstrap').error.code).toBe('unauthorized');
    const restored = ok(ADMIN, 'newMemberLink', { id });
    expect(restored.member).toMatchObject({ id, active: true, groups: [home.id] });
    expect(call(first.token, 'bootstrap').error.code).toBe('unauthorized');
    expect(ok(restored.token, 'bootstrap').me.name).toBe('Noa');
    expect(JSON.stringify(sheet('Members').rows)).not.toContain(restored.token);
  });

  it('newMemberLink refuses members who are also in groups the admin is not in', () => {
    gas.g.members_addToGroup(gas.g.members_findActiveByName('Member')[0], other.id);
    expect(call(ADMIN, 'newMemberLink', { id: ids.member }).error).toMatchObject({
      code: 'forbidden',
      details: { reason: 'foreign_groups' },
    });
    expect(ok(MEMBER, 'bootstrap').me.name).toBe('Member'); // the old link still works
  });

  it('revokeMember stops the link, but not for yourself', () => {
    expect(ok(ADMIN, 'revokeMember', { id: ids.member }).member).toMatchObject({ id: ids.member, active: false });
    expect(call(MEMBER, 'bootstrap').error.code).toBe('unauthorized');
    expect(call(ADMIN, 'revokeMember', { id: ids.admin }).error).toMatchObject({ code: 'forbidden', details: { reason: 'self' } });
    expect(ok(ADMIN, 'bootstrap').me.name).toBe('Admin');
  });

  it("setMemberGroups changes only the admin's groups and keeps at least one", () => {
    gas.g.members_addToGroup(gas.g.members_findActiveByName('Member')[0], other.id); // a group the admin is not in
    const gp = ok(ADMIN, 'inviteMember', { name: 'Dana', new_group_name: 'Grandparents' });

    const moved = ok(ADMIN, 'setMemberGroups', { id: ids.member, add: [gp.group.id], remove: [home.id] }).member;
    expect(moved.groups).toEqual([other.id, gp.group.id]);
    expect(ok(MEMBER, 'bootstrap').groups.map((g: any) => g.name)).toEqual(['Other family', 'Grandparents']);

    expect(call(ADMIN, 'setMemberGroups', { id: ids.member, add: [other.id] }).error.code).toBe('forbidden');
    expect(call(ADMIN, 'setMemberGroups', { id: ids.member, remove: [other.id] }).error.code).toBe('forbidden');
    expect(call(ADMIN, 'setMemberGroups', { id: ids.member, add: 'nope' }).error.code).toBe('invalid');
    expect(call(ADMIN, 'setMemberGroups', { id: gp.member.id, remove: [gp.group.id] }).error).toMatchObject({
      code: 'invalid',
      details: { reason: 'last_group' },
    });
    expect(member(gp.member.id).groups).toBe(gp.group.id);

    // Leaving only groups the admin is not in is fine; the member is then out of the admin's reach.
    expect(ok(ADMIN, 'setMemberGroups', { id: ids.member, remove: [gp.group.id] }).member.groups).toEqual([other.id]);
    expect(names(ok(ADMIN, 'listMembers').members)).toEqual(['Admin', 'Dana']);
    expect(call(ADMIN, 'newMemberLink', { id: ids.member }).error.code).toBe('not_found');
    expect(ok(MEMBER, 'bootstrap').groups.map((g: any) => g.id)).toEqual([other.id]);
  });

  it('never returns token hashes', () => {
    const invited = ok(ADMIN, 'inviteMember', { name: 'Noa', new_group_name: 'New' });
    const responses = [
      invited,
      ok(ADMIN, 'listMembers'),
      ok(ADMIN, 'newMemberLink', { id: invited.member.id }),
      ok(ADMIN, 'setMemberGroups', { id: invited.member.id, add: [home.id] }),
      ok(ADMIN, 'revokeMember', { id: invited.member.id }),
      ok(ADMIN, 'bootstrap'),
    ];
    const text = JSON.stringify(responses);
    expect(text).not.toContain('token_hash');
    for (const m of sheet('Members').dump()) expect(text).not.toContain(m.token_hash);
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

describe('script build id', () => {
  it('is a stable 12-character hash written at the end of Code.gs', () => {
    const id = scriptBuildId();
    expect(id).toMatch(/^[0-9a-f]{12}$/);
    expect(scriptBuildId()).toBe(id);
    const bundle = readFileSync(new URL('../apps-script/dist/Code.gs', import.meta.url), 'utf8');
    expect(bundle).toContain(`var SCRIPT_BUILD = '${id}';`);
    expect(bundle.trimEnd().endsWith(`var SCRIPT_BUILD = '${id}';`)).toBe(true);
  });

  it('is returned by bootstrap and the health check', () => {
    expect(ok(ADMIN, 'bootstrap').scriptBuild).toBe(scriptBuildId());
    expect(ok(MEMBER, 'bootstrap').scriptBuild).toBe(scriptBuildId());
    expect(gas.get().data.scriptBuild).toBe(scriptBuildId());
  });

  it('reports what the deployed script has, or nothing for scripts without one', () => {
    const old = createGas({ scriptBuild: 'abcdef012345' });
    expect(old.get().data.scriptBuild).toBe('abcdef012345');
    const none = createGas({ scriptBuild: null });
    expect(none.g.SCRIPT_BUILD).toBeUndefined();
    expect(none.get().data.scriptBuild).toBe('');
    none.g.setup_ensureTabs();
    addMember(none, { name: 'Admin', role: 'admin', groups: [none.g.groups_create('בית').id], token: ADMIN });
    expect(none.post({ token: ADMIN, action: 'bootstrap', payload: {} }).data.scriptBuild).toBe('');
  });

  it('dev server switch FAKE_SCRIPT_BUILD', () => {
    expect(fakeScriptBuild(undefined)).toBeUndefined();
    expect(fakeScriptBuild('')).toBeUndefined();
    expect(fakeScriptBuild('none')).toBeNull();
    expect(fakeScriptBuild('old')).not.toBe(scriptBuildId());
    expect(createSeededGas({ scriptBuild: fakeScriptBuild('old') }).get().data.scriptBuild).not.toBe(scriptBuildId());
  });

  it('old scripts answer "Unknown action" for actions they do not have', () => {
    expect(call(ADMIN, 'noSuchAction').error).toMatchObject({ code: 'invalid', message: 'Unknown action' });
  });
});
