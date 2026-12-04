import { describe, expect, it } from 'vitest';
import type { EmailImport, HeverHint, ScanResult } from '../src/api/gmail.ts';
import { gmailLink, groupSuggestions, guessWord, mergeScan } from '../src/lib/emailImport.ts';

const item = (over: Partial<EmailImport>): EmailImport => ({
  id: 'e1',
  message_id: 'm1',
  code: '1',
  title: 'x',
  amount: null,
  quantity: 1,
  purchased_at: '',
  used: false,
  status: 'pending',
  type_id: '',
  voucher_id: '',
  group_id: 'g1',
  scanned_at: '',
  hint: null,
  ...over,
});

describe('email import helpers', () => {
  it('guesses a word to recognize a voucher name by', () => {
    expect(guessWord("שובר יחיד לסרט קולנוע רגיל ''מובילנד '' 2026")).toBe('מובילנד');
    expect(guessWord('כרטיס לאיתכם ולצידכם: עוגת דבש ב-9 ₪ ברשת "מאפה נאמן" 2026')).toBe('מאפה נאמן');
    expect(guessWord('איתכם ולצידכם: 70 ₪ למימוש 100 ₪ בסניפי רשת GOOD PHARM')).toBe('GOOD PHARM');
    expect(guessWord('שובר ב-60 ₪ למימוש 100 ₪ באתר ובאפליקציית WOLT')).toBe('WOLT');
    expect(guessWord('10 שוברים ב-10 ₪: שובר ב-10 ₪ למימוש 50 ₪ בקבוצת FOX')).toBe('FOX');
    expect(guessWord('איתכם ולצידכם: התו המלא רמי לוי ב-250 ₪ למימוש 300 ₪ - אופן מימוש')).toBe('התו המלא רמי לוי');
    expect(guessWord('שובר איתכם ולצידכם: שישיית מי עדן מוגזים ב-6 ₪, למימוש בסניפי הרשתות')).toBe('שישיית מי עדן מוגזים');
  });

  it('groups suggestions by name, newest first', () => {
    const groups = groupSuggestions([
      item({ id: 'a', title: 'A', purchased_at: '2026-01-01', amount: 50 }),
      item({ id: 'b', title: 'B', purchased_at: '2026-05-01', used: true }),
      item({ id: 'c', title: 'A', purchased_at: '2026-03-01', amount: 50 }),
    ]);
    expect(groups.map((g) => [g.title, g.items.length, g.latest, g.used, g.amount])).toEqual([
      ['B', 1, '2026-05-01', 1, null],
      ['A', 2, '2026-03-01', 0, 50],
    ]);
  });

  it('groups used items the same way', () => {
    const groups = groupSuggestions([
      item({ id: 'a', title: 'A', status: 'used', purchased_at: '2026-02-01' }),
      item({ id: 'b', title: 'A', status: 'used', purchased_at: '2026-04-01' }),
      item({ id: 'c', title: 'B', status: 'used', purchased_at: '2026-03-01' }),
    ]);
    expect(groups.map((g) => [g.title, g.items.map((i) => i.id), g.latest])).toEqual([
      ['A', ['a', 'b'], '2026-04-01'],
      ['B', ['c'], '2026-03-01'],
    ]);
  });

  it('offers the built-in type of a name', () => {
    const movieland: HeverHint = {
      key: 'movieland',
      name_he: 'מובילנד',
      name_en: 'Movieland',
      color: '#dc2626',
      default_amount: null,
      default_expiry: '',
      keywords: ['מובילנד', 'movieland'],
    };
    const groups = groupSuggestions([
      item({ id: 'a', title: 'A' }),
      item({ id: 'b', title: 'A', hint: movieland }),
      item({ id: 'c', title: 'B' }),
      // Scripts from before suggested types send no hint at all.
      item({ id: 'd', title: 'C', hint: undefined as unknown as null }),
    ]);
    expect(groups.find((g) => g.title === 'A')!.hint).toEqual(movieland);
    expect(groups.find((g) => g.title === 'B')!.hint).toBeNull();
    expect(groups.find((g) => g.title === 'C')!.hint).toBeNull();
  });

  it('adds up scan steps', () => {
    const step = (over: Partial<ScanResult>): ScanResult => ({
      added: [],
      createdTypes: [],
      archived: 0,
      skipped: 0,
      pending: 0,
      scanned: 0,
      remaining: 0,
      total: 0,
      ...over,
    });
    const total = step({});
    mergeScan(total, step({ added: [{ type_id: 't1', count: 2 }], scanned: 40, remaining: 5, pending: 3, archived: 1 }));
    mergeScan(total, step({ added: [{ type_id: 't1', count: 1 }, { type_id: 't2', count: 1 }], scanned: 5, pending: 4 }));
    expect(total).toMatchObject({
      added: [
        { type_id: 't1', count: 3 },
        { type_id: 't2', count: 1 },
      ],
      scanned: 45,
      remaining: 0,
      pending: 4,
      archived: 1,
    });
  });

  it('links to the email in Gmail', () => {
    expect(gmailLink('fakemsg0000001')).toBe('https://mail.google.com/mail/#all/fakemsg0000001');
  });
});
