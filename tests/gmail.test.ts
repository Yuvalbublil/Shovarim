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

  it('reads "בעלות N ₪" as the value, after למימוש and בשווי', () => {
    const amount = (s: string) => gas.g.hever_amount_(s);
    expect(amount('תל אביב EAT: שובר ב-25 ₪ למנה בעלות 45 ₪')).toBe(45);
    expect(amount('שובר בעלות 2 ליטר לבחירה')).toBeNull();
    // Unchanged by the new pattern:
    expect(amount('70 ₪ למימוש 100 ₪ בסניפי רשת GOOD PHARM')).toBe(100);
    expect(amount('שובר קבוע איתכם ולצידכם ב-250 ₪ למימוש 300 ₪ בסניפי קרפור')).toBe(300);
    expect(amount('2 חולצות ב-99 ₪ לבחירה ולמימוש בחנויות')).toBeNull();
    expect(amount('מיץ פריניב 2 ליטר לבחירה ב-5 ₪ למימוש בסניפי')).toBeNull();
    expect(amount('שובר בשווי 50 ₪')).toBe(50);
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
    expect(match(TITLES.water, list)).toEqual({ type: null, hint: null });
    expect(match(TITLES.ramiLevy, list)).toMatchObject({ type: null, hint: { key: 'rami_levy' } });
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

describe('built-in brands', () => {
  beforeEach(() => setup([]));
  const hintKey = (title: string) => gas.g.hever_matchType_(title, []).hint?.key ?? null;

  const EXAMPLES: [string, string][] = [
    ["שובר יחיד לסרט קולנוע רגיל ''מובילנד '' 2026", 'movieland'],
    ["שובר פופקורן (בגודל בינוני) ושתייה ''מובילנד '' 2026", 'movieland'],
    ['איתכם ולצידכם: התו המלא רמי לוי ב-250 ₪ למימוש 300 ₪', 'rami_levy'],
    ['טרמינל "חבר": קפה לבחירה ב-1 ₪ בסניפי מקדונלד\'ס נתב"ג', 'mcdonalds'],
    ['איתכם ולצידכם: עוגת דבש ב-9 ₪ ברשת "מאפה נאמן" 2026', 'neeman'],
    ['איתכם ולצידכם: עוגת שמרים ב-20 ₪ למימוש בסניפי רשת "רולדין"', 'roladin'],
    ['איתכם ולצידכם: שובר ב-60 ₪ למימוש 100 ₪ באתר ובאפליקציית WOLT', 'wolt'],
    ['שובר ב-10 ₪ למימוש 50 ₪ ברשת FOX', 'fox'],
    ['שובר ב-200 ₪ למימוש 300 ₪ באתר "ספא פלוס" 2026', 'spa_plus'],
    ['תל אביב EAT: שובר ב-25 ₪ למנה בעלות 45 ₪', 'tlv_eat'],
    ['שובר בשווי 50 ₪ באתר משלוחה', 'mishloha'],
    ["דומינו'ס פיצה – פיצה משפחתית קלאסית במשלוח", 'dominos'],
    ['איתכם ולצידכם: 25% הנחה בחנויות H&M ו-H&M HOME לזמן מוגבל', 'hm'],
    ['שובר חנייה בהנחה באפליקציית "פנגו"', 'pango'],
    ['McDonald’s: קפה ב-1 ₪', 'mcdonalds'],
    [TITLES.goodPharm, 'good_pharm'],
    [TITLES.carrefour, 'carrefour'],
  ];

  it.each(EXAMPLES)('knows %s', (title, key) => {
    expect(hintKey(title)).toBe(key);
  });

  it('finds no brand in names without one', () => {
    for (const title of [
      '4 בקבוקי שתייה 1.5 ליטר לבחירה ב-10 ₪',
      'אובססיה 09/07/26 22:00',
      TITLES.water,
      'כרטיס להופעה של FOXTROT',
      'שובר HMM לבחירה',
      'מנוי WOLTERS',
    ]) {
      expect(hintKey(title), title).toBeNull();
    }
  });

  it('creates only Good Pharm and Carrefour by itself', () => {
    const hints = gas.g.HEVER_HINTS as { key: string; auto: boolean }[];
    expect(hints.filter((h) => h.auto).map((h) => h.key)).toEqual(['good_pharm', 'carrefour']);
    expect(hints.filter((h) => !h.auto)).toHaveLength(13);
    expect(new Set(hints.map((h) => h.key)).size).toBe(hints.length);
  });

  it('writes keywords the way names read after normalizing', () => {
    for (const h of gas.g.HEVER_HINTS as { key: string; keywords: string[]; color: string }[]) {
      for (const k of h.keywords) expect(gas.g.hever_norm_(k), h.key).toBe(k);
      expect(h.color, h.key).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('prefers the longer keyword, whatever the order of the list', () => {
    const both = 'שובר ל-FOX באתר משלוחה';
    expect(hintKey(both)).toBe('mishloha');
    (gas.g.HEVER_HINTS as unknown[]).reverse();
    expect(hintKey(both)).toBe('mishloha');
    // Equal length ("מובילנד", "רמי לוי"): the first in the list wins, so the answer is stable.
    expect(hintKey('מובילנד ורמי לוי')).toBe('rami_levy');
    (gas.g.HEVER_HINTS as unknown[]).reverse();
    expect(hintKey('מובילנד ורמי לוי')).toBe('movieland');
  });

  it('maps a suggested brand to a type the admin already has, by either name', () => {
    const t = (id: string, fields: Record<string, unknown>) => ({ id, name_he: '', name_en: '', email_match: '', deleted: false, ...fields });
    expect(gas.g.hever_matchType_(TITLES.movie, [t('ml', { name_en: 'Movieland' })])).toMatchObject({ type: { id: 'ml' }, hint: { key: 'movieland' } });
    expect(gas.g.hever_matchType_('עוגת דבש ברשת "מאפה נאמן"', [t('n', { name_en: "Ne'eman Bakery" })]).type.id).toBe('n');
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

describe('suggested brands', () => {
  beforeEach(() =>
    setup([
      heverMessage('m3', TITLES.carrefour, '9900000000035'),
      heverMessage('m5', TITLES.movie, '9900000000059'),
      heverMessage('m6', TITLES.movie, '9900000000066'),
      heverMessage('m7', TITLES.popcorn, '9900000000073'),
      heverMessage('m8', TITLES.ramiLevy, '9900000000080'),
      heverMessage('m9', TITLES.water, '', { pdfCode: '9900000000097' }),
    ]),
  );
  const pendingIds = (title: string) => imports().filter((i) => i.status === 'pending' && i.title === title).map((i) => i.id);
  const named = (en: string) => types().filter((x) => x.name_en === en && !x.deleted);

  it('wait for the admin instead of creating their type', () => {
    const r = scan();
    expect(r.createdTypes.map((x: { name_en: string }) => x.name_en)).toEqual(['Carrefour']);
    expect(types().map((x) => x.name_en).sort()).toEqual(['Carrefour', 'Good Pharm']);
    expect(r.pending).toBe(5);
    expect(vouchers().map((v) => v.code)).toEqual(['9900000000035']);
  });

  it('are added at once to a type the admin already has', () => {
    const ml = ok(ADMIN, 'addType', { name_he: 'מובילנד' }).type;
    const r = scan();
    expect(r.added).toContainEqual({ type_id: ml.id, count: 3 });
    expect(r.createdTypes.map((x: { name_en: string }) => x.name_en)).toEqual(['Carrefour']);
    expect(r.pending).toBe(2);
  });

  it('come with their type in the suggestions list', () => {
    scan();
    const byCode = Object.fromEntries(imports().map((i) => [i.code, i]));
    expect(byCode['9900000000059'].hint).toEqual({
      key: 'movieland',
      name_he: 'מובילנד',
      name_en: 'Movieland',
      color: '#dc2626',
      default_amount: null,
      default_expiry: '',
      keywords: ['מובילנד', 'movieland'],
    });
    expect(byCode['9900000000073'].hint.key).toBe('movieland');
    expect(byCode['9900000000080'].hint).toMatchObject({ key: 'rami_levy', name_he: 'רמי לוי', name_en: 'Rami Levy', default_amount: 300 });
    expect(byCode['9900000000097'].hint).toBeNull();
    // Worked out on read, not stored in the sheet.
    expect(gas.g.db_readAll('EmailImports').some((r: Record<string, unknown>) => 'hint' in r)).toBe(false);
    // Ignored ones keep it, and so do the items ignore / restore return.
    const ids = pendingIds(TITLES.popcorn);
    expect(ok(ADMIN, 'gmailResolve', { action: 'ignore', ids }).items[0].hint.key).toBe('movieland');
    expect(imports().find((i) => i.id === ids[0])).toMatchObject({ status: 'ignored', hint: { key: 'movieland' } });
    expect(ok(ADMIN, 'gmailResolve', { action: 'restore', ids }).items[0].hint.key).toBe('movieland');
  });

  it('are not offered once their type was deleted', () => {
    scan();
    const ml = ok(ADMIN, 'addType', { name_he: 'מובילנד' }).type;
    ok(ADMIN, 'deleteType', { id: ml.id });
    const items = imports();
    expect(items.filter((i) => i.title === TITLES.movie).map((i) => i.hint)).toEqual([null, null]);
    expect(items.find((i) => i.title === TITLES.ramiLevy)!.hint.key).toBe('rami_levy');
  });

  it('are added in one tap, which creates the type once', () => {
    scan();
    const r = ok(ADMIN, 'gmailResolve', { action: 'add', ids: pendingIds(TITLES.movie), hint: 'movieland', group_id: home.id });
    expect(r.type).toMatchObject({
      name_he: 'מובילנד',
      name_en: 'Movieland',
      color: '#dc2626',
      default_amount: null,
      default_expiry: '',
      email_match: 'מובילנד, movieland',
      deleted: false,
    });
    expect(r.vouchers).toHaveLength(2);
    expect(r.vouchers[0]).toMatchObject({ type_id: r.type.id, group_id: home.id, source: 'email', balance: null, expiry: '' });
    expect(r.items.map((i: { status: string }) => i.status)).toEqual(['added', 'added']);
    expect(named('Movieland')).toHaveLength(1);

    // The popcorn of the same brand goes to the same type.
    const again = ok(ADMIN, 'gmailResolve', { action: 'add', ids: pendingIds(TITLES.popcorn), hint: 'movieland' });
    expect(again.type.id).toBe(r.type.id);
    expect(again.vouchers).toHaveLength(1);
    expect(named('Movieland')).toHaveLength(1);
  });

  it('use the brand defaults', () => {
    scan();
    const r = ok(ADMIN, 'gmailResolve', { action: 'add', ids: pendingIds(TITLES.ramiLevy), hint: 'rami_levy' });
    expect(r.type).toMatchObject({ name_he: 'רמי לוי', default_amount: 300, email_match: 'רמי לוי, rami levy' });
    expect(r.vouchers[0]).toMatchObject({ code: '9900000000080', balance: 300 });
  });

  it('reuse a type that carries the brand name', () => {
    scan();
    const mine = ok(ADMIN, 'addType', { name_en: 'Movieland', color: '#0f766e' }).type;
    const r = ok(ADMIN, 'gmailResolve', { action: 'add', ids: pendingIds(TITLES.movie), hint: 'movieland' });
    expect(r.type).toMatchObject({ id: mine.id, color: '#0f766e' });
    expect(named('Movieland')).toHaveLength(1);
  });

  it('are added by later scans once the type exists', () => {
    scan();
    const r = ok(ADMIN, 'gmailResolve', { action: 'add', ids: pendingIds(TITLES.movie), hint: 'movieland' });
    mail.messages.push(heverMessage('m10', TITLES.movie, '9900000000110'));
    const next = scan();
    // The waiting popcorn and the new email.
    expect(next.added).toEqual([{ type_id: r.type.id, count: 2 }]);
    expect(next.createdTypes).toEqual([]);
    expect(vouchers().filter((v) => v.type_id === r.type.id).map((v) => v.code).sort()).toEqual([
      '9900000000059',
      '9900000000066',
      '9900000000073',
      '9900000000110',
    ]);
  });

  it('check the one-tap input', () => {
    scan();
    const ids = pendingIds(TITLES.movie);
    expect(call(ADMIN, 'gmailResolve', { action: 'add', ids, hint: 'nope' }).error).toMatchObject({
      code: 'invalid',
      details: { field: 'hint', reason: 'unknown' },
    });
    expect(call(ADMIN, 'gmailResolve', { action: 'add', ids }).error).toMatchObject({ code: 'invalid', details: { field: 'type_id' } });
    expect(call(ADMIN, 'gmailResolve', { action: 'add', ids, hint: 'movieland', type_id: goodPharm }).error).toMatchObject({
      code: 'invalid',
      details: { field: 'hint' },
    });
    expect(named('Movieland')).toHaveLength(0);
    expect(pendingIds(TITLES.movie)).toEqual(ids);
  });
});

describe('marking suggestions as used', () => {
  beforeEach(() => {
    setup([
      heverMessage('m5', TITLES.movie, '9900000000059'),
      heverMessage('m6', TITLES.movie, '9900000000066'),
      heverMessage('m7', TITLES.popcorn, '9900000000073'),
      heverMessage('m8', TITLES.ramiLevy, '9900000000080'),
    ]);
    scan();
  });
  const idsOf = (title: string, status = 'pending') => imports().filter((i) => i.status === status && i.title === title).map((i) => i.id);

  it('moves pending items to used without adding a voucher', () => {
    const ids = idsOf(TITLES.movie);
    const before = vouchers().length;
    const r = ok(ADMIN, 'gmailResolve', { action: 'used', ids });
    expect(r.items.map((i: { status: string }) => i.status)).toEqual(['used', 'used']);
    expect(r.items[0]).toMatchObject({ hint: { key: 'movieland' }, resolved_by: expect.any(String) });
    expect(r.vouchers).toEqual([]);
    expect(r.type).toBeNull();
    expect(vouchers()).toHaveLength(before);
    expect(types().map((x) => x.name_en)).not.toContain('Movieland');
  });

  it('lists used items and puts them back with unuse', () => {
    const ids = idsOf(TITLES.movie);
    ok(ADMIN, 'gmailResolve', { action: 'used', ids });
    expect(idsOf(TITLES.movie, 'used').sort()).toEqual([...ids].sort());
    expect(imports().find((i) => i.id === ids[0])).toMatchObject({ status: 'used', hint: { key: 'movieland' } });
    const r = ok(ADMIN, 'gmailResolve', { action: 'unuse', ids });
    expect(r.items.map((i: { status: string }) => i.status)).toEqual(['pending', 'pending']);
    expect(idsOf(TITLES.movie).sort()).toEqual([...ids].sort());
  });

  it('are not added or suggested again by a rescan, even once a matching type exists', () => {
    const ids = idsOf(TITLES.movie);
    ok(ADMIN, 'gmailResolve', { action: 'used', ids });
    const ml = ok(ADMIN, 'addType', { name_he: 'מובילנד' }).type;
    const r = scan();
    // Only the waiting popcorn is filed under the new type.
    expect(r.added).toEqual([{ type_id: ml.id, count: 1 }]);
    expect(r.pending).toBe(1);
    expect(vouchers().map((v) => v.code)).toEqual(['9900000000073']);
    expect(idsOf(TITLES.movie, 'used').sort()).toEqual([...ids].sort());
    expect(scan()).toMatchObject({ added: [], scanned: 0 });
  });

  it('marks many at once', () => {
    mail.messages = Array.from({ length: 120 }, (_, i) => heverMessage(`u${i}`, TITLES.water, String(9900000000200 + i)));
    scan();
    scan();
    scan();
    const ids = imports()
      .filter((i) => i.status === 'pending')
      .map((i) => i.id);
    expect(ids).toHaveLength(124);
    // Some ids twice, and more than the old cap of 500 in one call.
    const many = [...ids, ...ids, ...ids, ...ids, ...ids];
    expect(many.length).toBeGreaterThan(500);
    const r = ok(ADMIN, 'gmailResolve', { action: 'used', ids: many });
    expect(r.items).toHaveLength(124);
    expect(imports().filter((i) => i.status === 'pending')).toEqual([]);
    expect(imports().filter((i) => i.status === 'used')).toHaveLength(124);
    expect(call(ADMIN, 'gmailResolve', { action: 'used', ids: Array.from({ length: 1001 }, (_, i) => `e${i}`) }).error.code).toBe('invalid');
  });

  it('only acts on items in the right state', () => {
    const movie = idsOf(TITLES.movie);
    const popcorn = idsOf(TITLES.popcorn);
    ok(ADMIN, 'gmailResolve', { action: 'ignore', ids: popcorn });
    const rami = ok(ADMIN, 'gmailResolve', { action: 'add', ids: idsOf(TITLES.ramiLevy), hint: 'rami_levy' }).items[0];
    // Ignored and added items are not pending: nothing changes.
    expect(ok(ADMIN, 'gmailResolve', { action: 'used', ids: [...popcorn, rami.id] }).items).toEqual([]);
    expect(gas.g.db_readAll('EmailImports').find((r: { id: string }) => r.id === rami.id).status).toBe('added');
    expect(idsOf(TITLES.popcorn, 'ignored')).toEqual(popcorn);
    // Pending items are not used, so unuse leaves them; restore does not touch used ones.
    expect(ok(ADMIN, 'gmailResolve', { action: 'unuse', ids: movie }).items).toEqual([]);
    ok(ADMIN, 'gmailResolve', { action: 'used', ids: movie });
    expect(ok(ADMIN, 'gmailResolve', { action: 'restore', ids: movie }).items).toEqual([]);
    expect(ok(ADMIN, 'gmailResolve', { action: 'add', ids: movie, hint: 'movieland' }).vouchers).toEqual([]);
    expect(idsOf(TITLES.movie, 'used')).toHaveLength(2);
  });

  it('is for admins only', () => {
    expect(call(MEMBER, 'gmailResolve', { action: 'used', ids: idsOf(TITLES.movie) }).error.code).toBe('forbidden');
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
