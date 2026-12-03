import { beforeEach, describe, expect, it } from 'vitest';
import { addMember, createGas, type Gas } from '../dev/fake-gas.ts';
import { heverHtml, heverMessage, TITLES, USED_LABEL, type FakeGmailState } from '../dev/fake-gmail.ts';

const ADMIN = 'admin-token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const MEMBER = 'member-token-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

let gas: Gas;
let mail: FakeGmailState;
let home: { id: string };
let goodPharm: string;

function call(token: string, action: string, payload: Record<string, unknown> = {}) {
  return gas.post({ token, action, payload });
}
function ok(token: string, action: string, payload: Record<string, unknown> = {}) {
  const res = call(token, action, payload);
  if (!res.ok) throw new Error(`${action}: ${JSON.stringify(res.error)}`);
  return res.data;
}
const boot = () => ok(ADMIN, 'bootstrap');
const vouchers = () => boot().vouchers as Record<string, any>[];
const types = () => boot().types as Record<string, any>[];
const imports = () => ok(ADMIN, 'gmailImports').items as Record<string, any>[];
const scan = () => ok(ADMIN, 'gmailScan', { group_id: home.id });

function setup(messages: FakeGmailState['messages'], opts: { gmail?: boolean } = {}) {
  mail = { messages };
  gas = createGas(opts.gmail === false ? {} : { gmail: mail });
  gas.g.setup_ensureTabs();
  home = gas.g.groups_create('בית');
  addMember(gas, { name: 'Admin', role: 'admin', groups: [home.id], token: ADMIN });
  addMember(gas, { name: 'Member', groups: [home.id], token: MEMBER });
  goodPharm = ok(ADMIN, 'addType', { name_he: 'גוד פארם', name_en: 'Good Pharm', balance_url: 'https://multipass.co.il/GetBalance' }).type.id;
}

describe('reading a Hever email', () => {
  beforeEach(() => setup([]));

  it('takes the name, value, quantity, purchase date and code', () => {
    const p = gas.g.hever_parse_({
      subject: 'כרטיס לאיתכם ולצידכם: 70 ₪ למימוש 100 ₪ בסניפי רשת GOOD PHARM',
      html: heverHtml(TITLES.goodPharm, 2, '13/11/26 13:46'),
      attachments: [{ name: 'a9900000001234.pdf', id: 'x' }],
    });
    expect(p).toMatchObject({ title: TITLES.goodPharm, amount: 100, quantity: 2, purchasedAt: '2026-11-13', codes: ['9900000001234'] });
    expect(p.unreadPdfs).toEqual([]);
  });

  it('reads plain-text bodies and falls back to the subject', () => {
    const text = `| שלום, לנוחותך מצורף שובר |\n| שם השובר | מספר שובר | תאריך רכישה |\n| 10 שוברים ב-10 ₪: שובר ב-10 ₪ למימוש 50 ₪ בקבוצת FOX | סך הכל כמות: 1 | 07/10/25 20:38 |`;
    const p = gas.g.hever_parse_({ subject: 'x', text, attachments: [{ name: 'a9900000005678.pdf' }] });
    expect(p).toMatchObject({ title: '10 שוברים ב-10 ₪: שובר ב-10 ₪ למימוש 50 ₪ בקבוצת FOX', amount: 50, purchasedAt: '2025-10-07' });
    const q = gas.g.hever_parse_({ subject: 'כרטיס לשובר ב-200 ₪ למימוש 300 ₪ באתר "ספא פלוס" 2026', attachments: [] });
    expect(q).toMatchObject({ title: 'שובר ב-200 ₪ למימוש 300 ₪ באתר "ספא פלוס" 2026', amount: 300, codes: [] });
  });

  it('reads the value only when the name states one', () => {
    const amount = (s: string) => gas.g.hever_amount_(s);
    expect(amount(TITLES.carrefour)).toBe(300);
    expect(amount(TITLES.carrefourOld)).toBe(400);
    expect(amount('שובר בשווי 50 ₪ למימוש באפליקציית "משלוחה"')).toBe(50);
    expect(amount('שובר ב-1,999 ₪ למימוש 2,500 ₪')).toBe(2500);
    expect(amount(TITLES.water)).toBeNull();
    expect(amount(TITLES.movie)).toBeNull();
    expect(amount('מיץ פריניב 2 ליטר לבחירה ב-5 ₪ למימוש 2 ליטר')).toBeNull();
  });

  it('finds codes in attachment names or inside the PDF', () => {
    expect(gas.g.hever_codeFromName_('a9900000009012.pdf')).toBe('9900000009012');
    expect(gas.g.hever_codeFromName_('voucher.pdf')).toBe('');
    expect(gas.g.hever_codeFromPdf_('%PDF-1.4 ... /Title (code #a9900000009012)')).toBe('9900000009012');
  });
});

describe('matching a voucher name to a type', () => {
  beforeEach(() => setup([]));
  const match = (title: string, list: Record<string, unknown>[]) => gas.g.hever_matchType_(title, list);
  const t = (id: string, fields: Record<string, unknown>) => ({ id, name_he: '', name_en: '', email_match: '', deleted: false, ...fields });

  it('uses the type names, ignoring case and quote marks', () => {
    const list = [t('gp', { name_en: 'Good Pharm' }), t('ml', { name_he: 'מובילנד' })];
    expect(match(TITLES.goodPharm, list).type.id).toBe('gp');
    expect(match(TITLES.movie, list).type.id).toBe('ml');
    expect(match(TITLES.ramiLevy, list)).toEqual({ type: null, hint: null });
  });

  it('prefers the longest word and treats a tie between types as unknown', () => {
    const list = [t('a', { email_match: 'מובילנד' }), t('b', { email_match: 'פופקורן, מובילנד' })];
    expect(match(TITLES.movie, list).type).toBeNull();
    const list2 = [t('a', { email_match: 'מובילנד' }), t('b', { email_match: 'פופקורן (בגודל בינוני)' })];
    expect(match(TITLES.popcorn, list2).type.id).toBe('b');
  });

  it('does not match Latin words inside other words, or deleted types', () => {
    expect(match('שובר למימוש באתר MAXIMUM', [t('m', { name_en: 'Max' })]).type).toBeNull();
    expect(match('שובר בקבוצת FOX', [t('f', { name_en: 'Fox' })]).type.id).toBe('f');
    expect(match(TITLES.goodPharm, [t('gp', { name_en: 'Good Pharm', deleted: true })]).type).toBeNull();
  });

  it('knows Good Pharm and Carrefour without being taught', () => {
    const hebrewOnly = [t('gp', { name_he: 'גוד פארם' })];
    const r = match(TITLES.goodPharm, hebrewOnly);
    expect(r.type.id).toBe('gp');
    expect(r.hint.key).toBe('good_pharm');
    const c = match(TITLES.carrefour, hebrewOnly);
    expect(c.type).toBeNull();
    expect(c.hint).toMatchObject({ key: 'carrefour', default_amount: 300 });
  });
});

describe('scanning Gmail', () => {
  beforeEach(() =>
    setup([
      heverMessage('m1', TITLES.goodPharm, '9900000000011'),
      heverMessage('m2', TITLES.goodPharm, '9900000000028'),
      heverMessage('m3', TITLES.carrefour, '9900000000035', { date: '2026-07-30T17:35:59Z' }),
      heverMessage('m4', TITLES.carrefourOld, '9900000000042', { labels: [USED_LABEL] }),
      heverMessage('m5', TITLES.movie, '9900000000059'),
      heverMessage('m6', TITLES.movie, '9900000000066'),
      heverMessage('m7', TITLES.water, '', { pdfCode: '9900000000097' }),
      { id: 'm8', from: 'webmaster@icmega.org', subject: 'Your order(120000000) from Hvr', text: 'אישור הזמנה' },
    ]),
  );

  it('adds known vouchers, creates Carrefour, archives used ones and suggests the rest', () => {
    const r = scan();
    const carrefour = types().find((x) => x.name_en === 'Carrefour')!;
    expect(carrefour).toMatchObject({ name_he: 'קרפור', default_amount: 300, default_expiry: '2030-12-31' });
    expect(r.createdTypes.map((x: { id: string }) => x.id)).toEqual([carrefour.id]);
    expect(r).toMatchObject({ archived: 1, skipped: 0, pending: 3, scanned: 7, remaining: 0, total: 7 });
    expect(Object.fromEntries(r.added.map((a: { type_id: string; count: number }) => [a.type_id, a.count]))).toEqual({
      [goodPharm]: 2,
      [carrefour.id]: 2,
    });

    const byCode = Object.fromEntries(vouchers().map((v) => [v.code, v]));
    expect(byCode['9900000000011']).toMatchObject({
      type_id: goodPharm,
      group_id: home.id,
      balance: 100,
      original_amount: 100,
      expiry: '2030-12-31', // the Good Pharm hint's expiry: the type has none
      status: 'active',
      source: 'email',
      barcode_format: 'qr_code',
    });
    expect(byCode['9900000000011'].notes).toBe(`חבר · ${TITLES.goodPharm} · נרכש 13/11/2026`);
    expect(byCode['9900000000035']).toMatchObject({ type_id: carrefour.id, balance: 300, status: 'active' });
    expect(byCode['9900000000042']).toMatchObject({ type_id: carrefour.id, balance: 400, status: 'archived' });

    const history = boot().history.filter((h: { voucher_id: string }) => h.voucher_id === byCode['9900000000035'].id);
    expect(history).toEqual([expect.objectContaining({ kind: 'import_email', amount: 300, date: '2026-07-30', note: 'Gmail' })]);
    expect(JSON.stringify(boot().history)).not.toContain('9900000000035');

    const pending = imports().filter((i) => i.status === 'pending');
    expect(pending.map((i) => i.code).sort()).toEqual(['9900000000059', '9900000000066', '9900000000097']);
    expect(pending.find((i) => i.code === '9900000000097')).toMatchObject({ title: TITLES.water, amount: null, used: false });
  });

  it('reads each email once', () => {
    scan();
    const gets = mail.gets;
    const again = scan();
    expect(mail.gets).toBe(gets);
    expect(again).toMatchObject({ added: [], createdTypes: [], scanned: 0, pending: 3 });
    expect(vouchers()).toHaveLength(4);
  });

  it('continues in batches', () => {
    mail.messages = Array.from({ length: 45 }, (_, i) => heverMessage(`b${i}`, TITLES.goodPharm, String(9800000000000 + i)));
    const first = scan();
    expect(first).toMatchObject({ scanned: 40, remaining: 5 });
    const second = scan();
    expect(second).toMatchObject({ scanned: 5, remaining: 0 });
    expect(vouchers()).toHaveLength(45);
  });

  it('links a voucher that was already typed in by hand instead of adding it twice', () => {
    const v = ok(ADMIN, 'addVoucher', { type_id: goodPharm, code: '9900-0000-00011', balance: 37 }).voucher;
    scan();
    expect(vouchers().filter((x) => x.type_id === goodPharm)).toHaveLength(2);
    const sheetRows = gas.g.db_readAll('EmailImports');
    expect(sheetRows.find((r: { code: string }) => r.code === '9900000000011')).toMatchObject({ status: 'added', voucher_id: v.id });
  });

  it('archives a voucher whose email gets the used label later', () => {
    scan();
    mail.messages.find((m) => m.id === 'm3')!.labels = [USED_LABEL];
    const r = scan();
    expect(r.archived).toBe(1);
    const v = vouchers().find((x) => x.code === '9900000000035')!;
    expect(v.status).toBe('archived');
    expect(boot().history.filter((h: { voucher_id: string }) => h.voucher_id === v.id).map((h: { kind: string }) => h.kind)).toEqual([
      'import_email',
      'archive',
    ]);
    expect(scan().archived).toBe(0);
  });

  it('uses the type defaults when the email does not state a value', () => {
    const water = ok(ADMIN, 'addType', { name_he: 'מי עדן', default_amount: 6, default_expiry: '31/12/2027' }).type;
    expect(water).toMatchObject({ default_amount: 6, default_expiry: '2027-12-31', email_match: '' });
    scan();
    expect(vouchers().find((x) => x.code === '9900000000097')).toMatchObject({ type_id: water.id, balance: 6, expiry: '2027-12-31' });
  });

  it('does not bring back a known type that was deleted', () => {
    ok(ADMIN, 'deleteType', { id: goodPharm });
    const r = scan();
    expect(types().filter((x) => x.name_en === 'Good Pharm' && !x.deleted)).toHaveLength(0);
    expect(r.pending).toBe(5);
  });
});

describe('suggestions', () => {
  beforeEach(() => {
    setup([
      heverMessage('m5', TITLES.movie, '9900000000059'),
      heverMessage('m6', TITLES.movie, '9900000000066'),
      heverMessage('m7', TITLES.popcorn, '9900000000073'),
      heverMessage('m8', TITLES.ramiLevy, '9900000000080', { labels: [USED_LABEL] }),
    ]);
    scan();
  });
  const pendingIds = (title: string) => imports().filter((i) => i.status === 'pending' && i.title === title).map((i) => i.id);

  it('adds a suggestion under a type and remembers the word for next time', () => {
    const movieland = ok(ADMIN, 'addType', { name_en: 'Cinema' }).type;
    const r = ok(ADMIN, 'gmailResolve', { action: 'add', ids: pendingIds(TITLES.movie), type_id: movieland.id, remember: 'מובילנד' });
    expect(r.vouchers).toHaveLength(2);
    expect(r.vouchers[0]).toMatchObject({ type_id: movieland.id, source: 'email', balance: null, group_id: home.id });
    expect(r.type.email_match).toBe('מובילנד');
    // The popcorn voucher now matches the taught word and is added by the next scan.
    expect(scan().added).toEqual([{ type_id: movieland.id, count: 1 }]);
    expect(imports().filter((i) => i.status === 'pending').map((i) => i.title)).toEqual([TITLES.ramiLevy]);
  });

  it('adds used vouchers as archived', () => {
    const rami = ok(ADMIN, 'addType', { name_he: 'תו הזהב', default_amount: 300 }).type;
    ok(ADMIN, 'gmailResolve', { action: 'add', ids: pendingIds(TITLES.ramiLevy), type_id: rami.id });
    expect(vouchers().find((v) => v.code === '9900000000080')).toMatchObject({ status: 'archived', balance: 300 });
  });

  it('ignores and restores', () => {
    const ids = pendingIds(TITLES.popcorn);
    expect(ok(ADMIN, 'gmailResolve', { action: 'ignore', ids }).items[0].status).toBe('ignored');
    expect(scan().pending).toBe(3);
    expect(imports().find((i) => i.id === ids[0])?.status).toBe('ignored');
    expect(ok(ADMIN, 'gmailResolve', { action: 'restore', ids }).items[0].status).toBe('pending');
  });

  it('checks its input', () => {
    expect(call(ADMIN, 'gmailResolve', { action: 'add', ids: pendingIds(TITLES.movie) }).error.code).toBe('invalid');
    expect(call(ADMIN, 'gmailResolve', { action: 'nope', ids: ['x'] }).error.code).toBe('invalid');
    expect(call(ADMIN, 'gmailResolve', { action: 'ignore', ids: [] }).error.code).toBe('invalid');
    const t = ok(ADMIN, 'addType', { name_en: 'X' }).type;
    expect(call(ADMIN, 'gmailResolve', { action: 'add', ids: pendingIds(TITLES.movie), type_id: t.id, remember: 'x'.repeat(101) }).error.code).toBe(
      'invalid',
    );
  });
});

describe('access and setup', () => {
  it('is for admins only', () => {
    setup([]);
    for (const action of ['gmailScan', 'gmailImports', 'gmailResolve']) {
      expect(call(MEMBER, action, { action: 'ignore', ids: ['x'] }).error.code).toBe('forbidden');
    }
  });

  it('explains when Gmail is not connected', () => {
    setup([], { gmail: false });
    expect(call(ADMIN, 'gmailScan').error.code).toBe('gmail_unavailable');
    setup([]);
    mail.failWith = 'Request had insufficient authentication scopes.';
    expect(call(ADMIN, 'gmailScan').error.code).toBe('gmail_unavailable');
    mail.failWith = 'Backend Error';
    expect(call(ADMIN, 'gmailScan').error.code).toBe('gmail_error');
  });

  it('asks for Setup when the EmailImports tab is missing', () => {
    setup([]);
    const ss = gas.ss as unknown as { sheets: { getName(): string }[] };
    ss.sheets = ss.sheets.filter((s) => s.getName() !== 'EmailImports');
    expect(call(ADMIN, 'gmailScan').error.code).toBe('setup_needed');
    expect(call(ADMIN, 'gmailImports').error.code).toBe('setup_needed');
  });

  it('reads bodies that arrive as bytes', () => {
    setup([{ ...heverMessage('m1', TITLES.goodPharm, '9900000000011'), bytes: true }]);
    scan();
    expect(vouchers()[0]).toMatchObject({ code: '9900000000011', balance: 100 });
  });

  it('keeps email words tidy on types', () => {
    setup([]);
    const t = ok(ADMIN, 'updateType', { id: goodPharm, patch: { email_match: ' GOOD PHARM ,, good pharm, גוד  פארם ', default_amount: '' } }).type;
    expect(t).toMatchObject({ email_match: 'GOOD PHARM, גוד פארם', default_amount: null });
    expect(call(ADMIN, 'updateType', { id: goodPharm, patch: { default_expiry: 'soon' } }).error.code).toBe('invalid');
  });
});
