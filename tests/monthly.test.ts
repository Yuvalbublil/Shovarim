import { beforeEach, describe, expect, it } from 'vitest';
import { addMember, createGas, type Gas } from '../dev/fake-gas.ts';
import { heverMessage, TITLES, type FakeGmailState } from '../dev/fake-gmail.ts';

const ADMIN = 'admin-token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const MEMBER = 'member-token-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

let gas: Gas;
let mail: FakeGmailState;
let home: { id: string };

function call(token: string, action: string, payload: Record<string, unknown> = {}) {
  return gas.post({ token, action, payload });
}
function ok(token: string, action: string, payload: Record<string, unknown> = {}) {
  const res = call(token, action, payload);
  if (!res.ok) throw new Error(`${action}: ${JSON.stringify(res.error)}`);
  return res.data;
}
const boot = () => ok(ADMIN, 'bootstrap');
const typeId = (nameEn: string) => (boot().types as any[]).find((t) => t.name_en === nameEn && !t.deleted)?.id;
/** bought per goal, in goal order: [good pharm, rami levy / carrefour] */
const bought = (st: any) => st.progress.map((p: any) => p.bought);

/** A Hever email bought on `day` (yyyy-mm-dd). */
const email = (id: string, title: string, day: string, quantity = 1) =>
  heverMessage(id, title, `99000000${id.replace(/\D/g, '').padStart(5, '0')}`, { date: `${day}T10:00:00Z`, quantity });

function setup(messages: FakeGmailState['messages'] = []) {
  mail = { messages };
  gas = createGas({ gmail: mail });
  gas.g.setup_ensureTabs();
  home = gas.g.groups_create('בית');
  addMember(gas, { name: 'Admin', role: 'admin', groups: [home.id], token: ADMIN });
  addMember(gas, { name: 'Member', groups: [home.id], token: MEMBER });
  gas.g.monthly_seedOnce_();
}

function daily(day: string) {
  gas.setToday(day);
  return gas.g.monthly_daily();
}

describe('default goals', () => {
  beforeEach(() => setup());

  it('Setup adds Good Pharm ×2 and Rami Levy / Carrefour ×1, creating the types', () => {
    const goals = boot().goals as any[];
    expect(goals).toHaveLength(2);
    expect(goals[0]).toMatchObject({ count: 2, type_ids: typeId('Good Pharm') });
    expect(goals[1]).toMatchObject({ count: 1, type_ids: `${typeId('Rami Levy')},${typeId('Carrefour')}` });
  });

  it('only once, even after every goal was deleted', () => {
    for (const g of boot().goals) ok(ADMIN, 'deleteGoal', { id: g.id });
    gas.g.monthly_seedOnce_();
    expect(boot().goals).toHaveLength(0);
    // The app's button brings them back on request.
    ok(MEMBER, 'addDefaultGoals');
    expect(boot().goals).toHaveLength(2);
    expect(call(MEMBER, 'addDefaultGoals').error.code).toBe('duplicate');
  });

  it('uses the types that already exist', () => {
    gas = createGas({ gmail: { messages: [] } });
    gas.g.setup_ensureTabs();
    home = gas.g.groups_create('בית');
    addMember(gas, { name: 'Admin', role: 'admin', groups: [home.id], token: ADMIN });
    const gp = ok(ADMIN, 'addType', { name_he: 'גוד פארם', name_en: 'Good Pharm' }).type.id;
    gas.g.monthly_seedOnce_();
    expect(boot().goals[0].type_ids).toBe(gp);
    expect((boot().types as any[]).filter((t) => t.name_en === 'Good Pharm')).toHaveLength(1);
  });
});

describe('editing goals', () => {
  beforeEach(() => setup());

  it('anyone adds a goal; only admins edit or delete', () => {
    const movie = ok(MEMBER, 'addType', { name_en: 'Movieland', name_he: 'מובילנד' }).type.id;
    const g = ok(MEMBER, 'addGoal', { label: 'Cinema', type_ids: [movie], count: 1 }).goal;
    expect(g).toMatchObject({ label: 'Cinema', type_ids: movie, count: 1 });
    expect(call(MEMBER, 'updateGoal', { id: g.id, patch: { count: 3 } }).error.code).toBe('forbidden');
    expect(call(MEMBER, 'deleteGoal', { id: g.id }).error.code).toBe('forbidden');
    expect(ok(ADMIN, 'updateGoal', { id: g.id, patch: { count: 3 } }).goal.count).toBe(3);
    ok(ADMIN, 'deleteGoal', { id: g.id });
    expect((boot().goals as any[]).some((x) => x.id === g.id)).toBe(false);
  });

  it('checks the count and the types', () => {
    const gp = typeId('Good Pharm');
    expect(call(MEMBER, 'addGoal', { type_ids: [gp], count: 0 }).error.code).toBe('invalid');
    expect(call(MEMBER, 'addGoal', { type_ids: [gp], count: 1.5 }).error.code).toBe('invalid');
    expect(call(MEMBER, 'addGoal', { type_ids: [], count: 1 }).error.code).toBe('invalid');
    expect(call(MEMBER, 'addGoal', { type_ids: ['t_nope'], count: 1 }).error.code).toBe('not_found');
  });
});

describe('counting this month', () => {
  it('counts Hever emails of this month, with their quantity', () => {
    setup([
      email('m1', TITLES.goodPharm, '2026-12-03', 2),
      email('m2', TITLES.carrefour, '2026-12-10'),
      email('m3', TITLES.goodPharm, '2026-11-28'), // last month
      email('m4', TITLES.wolt, '2026-12-05'), // not a goal
    ]);
    const st = daily('2026-12-12');
    expect(bought(st)).toEqual([2, 1]);
    expect(st.complete).toBe(true);
    expect(boot().monthly.progress.map((p: any) => p.bought)).toEqual([2, 1]);
  });

  it('a Rami Levy email counts for the Rami Levy / Carrefour goal', () => {
    setup([email('m1', TITLES.ramiLevy, '2026-12-02')]);
    expect(bought(daily('2026-12-12'))).toEqual([0, 1]);
  });

  it('reads each email once', () => {
    setup([email('m1', TITLES.goodPharm, '2026-12-03')]);
    daily('2026-12-12');
    const gets = mail.gets;
    daily('2026-12-13');
    expect(mail.gets).toBe(gets);
    mail.messages.push(email('m2', TITLES.goodPharm, '2026-12-13'));
    expect(bought(daily('2026-12-14'))).toEqual([2, 0]);
  });

  it('counts the app’s own scans, and does not count an imported voucher twice', () => {
    setup([email('m1', TITLES.goodPharm, '2026-12-03')]);
    gas.setToday('2026-12-12');
    ok(ADMIN, 'gmailScan', { group_id: home.id });
    expect(boot().monthly.progress.map((p: any) => p.bought)).toEqual([1, 0]);
    expect(bought(daily('2026-12-12'))).toEqual([1, 0]);
  });

  it('does not count vouchers added in the app (old vouchers are entered when the app is set up)', () => {
    setup();
    ok(ADMIN, 'addVoucher', { group_id: home.id, type_id: typeId('Carrefour'), code: '123456', balance: 300 });
    ok(ADMIN, 'addVoucher', { group_id: home.id, type_id: typeId('Good Pharm'), code: '654321', balance: 100, source: 'scan' });
    expect(boot().monthly.progress.map((p: any) => p.bought)).toEqual([0, 0]);
  });

  it('counts by the purchase date in the email, not when it was scanned', () => {
    setup([email('m1', TITLES.goodPharm, '2026-11-28'), email('m2', TITLES.goodPharm, '2026-12-02')]);
    gas.setToday('2026-12-12');
    ok(ADMIN, 'gmailScan', { group_id: home.id });
    expect(boot().monthly.progress.map((p: any) => p.bought)).toEqual([1, 0]);
  });

  it('starts again from zero on the 1st', () => {
    setup([email('m1', TITLES.goodPharm, '2026-12-03', 2), email('m2', TITLES.carrefour, '2026-12-10')]);
    expect(daily('2026-12-31').complete).toBe(true);
    const jan = daily('2027-01-01');
    expect(bought(jan)).toEqual([0, 0]);
    expect(jan.complete).toBe(false);
    expect(jan.in_window).toBe(false);
  });
});

describe('reminder email', () => {
  beforeEach(() => setup([email('m1', TITLES.goodPharm, '2026-12-03')]));

  it('is sent once, when the last 7 days start, while something is missing', () => {
    expect(daily('2026-12-24').in_window).toBe(false);
    expect(gas.sent).toHaveLength(0);
    const st = daily('2026-12-25');
    expect(st).toMatchObject({ in_window: true, days_left: 6, email_sent: true });
    expect(gas.sent).toHaveLength(1);
    expect(gas.sent[0].to).toBe('owner@example.com');
    expect(gas.sent[0].body).toContain('גוד פארם: נקנו 1 מתוך 2');
    expect(gas.sent[0].body).toContain('רמי לוי / קרפור: נקנו 0 מתוך 1');
    for (const d of ['2026-12-26', '2026-12-29', '2026-12-31']) daily(d);
    expect(gas.sent).toHaveLength(1);
  });

  it('is not sent when everything was bought', () => {
    mail.messages.push(email('m2', TITLES.goodPharm, '2026-12-20'), email('m3', TITLES.ramiLevy, '2026-12-21'));
    daily('2026-12-27');
    expect(gas.sent).toHaveLength(0);
  });

  it('names a goal by its label and lists only what is missing', () => {
    const movie = ok(ADMIN, 'addType', { name_en: 'Movieland', name_he: 'מובילנד' }).type.id;
    ok(ADMIN, 'addGoal', { label: 'קולנוע', type_ids: [movie], count: 1 });
    mail.messages.push(email('m2', TITLES.goodPharm, '2026-12-20'));
    daily('2026-12-30');
    expect(gas.sent[0].body).toContain('קולנוע: נקנו 0 מתוך 1');
    expect(gas.sent[0].body).not.toContain('גוד פארם');
  });

  it('comes again next month', () => {
    daily('2026-12-25');
    daily('2027-01-20');
    expect(gas.sent).toHaveLength(1);
    daily('2027-01-25');
    expect(gas.sent).toHaveLength(2);
  });

  it('admins turn the daily check on and off; never two triggers', () => {
    expect(call(MEMBER, 'setMonthlyEmail', { on: true }).error.code).toBe('forbidden');
    expect(ok(ADMIN, 'setMonthlyEmail', { on: true }).monthly.email_on).toBe(true);
    ok(ADMIN, 'setMonthlyEmail', { on: true });
    expect(gas.triggers).toEqual([{ fn: 'monthly_daily', everyDays: 1, atHour: 9 }]);
    expect(ok(ADMIN, 'setMonthlyEmail', { on: false }).monthly.email_on).toBe(false);
    expect(gas.triggers).toHaveLength(0);
  });
});

describe('the banner window', () => {
  it('is the last 7 days of each month', () => {
    setup();
    const w = (d: string) => gas.g.monthly_when_(d);
    expect(w('2026-12-24')).toMatchObject({ inWindow: false, daysLeft: 7 });
    expect(w('2026-12-25')).toMatchObject({ inWindow: true, daysLeft: 6 });
    expect(w('2027-02-22')).toMatchObject({ inWindow: true, daysLeft: 6 });
    expect(w('2028-02-22')).toMatchObject({ inWindow: false, daysLeft: 7 });
  });
});
