import type { EmailImport, HeverHint, ScanResult } from '../api/gmail.ts';

/** Suggestions with the same voucher name, shown as one card ("×4"). */
export interface SuggestionGroup {
  title: string;
  items: EmailImport[];
  /** The value stated in the email (the same for every item of a name). */
  amount: number | null;
  /** Latest purchase date (ISO) or ''. */
  latest: string;
  used: number;
  /** The built-in type to offer in one tap (from the first item that has one). */
  hint: HeverHint | null;
}

/** Groups waiting suggestions by name, the most recently bought first. */
export function groupSuggestions(items: EmailImport[]): SuggestionGroup[] {
  const byTitle = new Map<string, SuggestionGroup>();
  for (const it of items) {
    let g = byTitle.get(it.title);
    if (!g) {
      g = { title: it.title, items: [], amount: it.amount ?? null, latest: '', used: 0, hint: null };
      byTitle.set(it.title, g);
    }
    g.items.push(it);
    if (!g.hint && it.hint) g.hint = it.hint;
    if ((it.purchased_at || '') > g.latest) g.latest = it.purchased_at || '';
    if (it.used) g.used++;
  }
  return [...byTitle.values()].sort((a, b) => b.latest.localeCompare(a.latest) || a.title.localeCompare(b.title));
}

/** Words that name a place, not a brand ("בסניפי הרשתות"). */
const GENERIC = new Set(['הרשתות', 'רשת', 'הרשת', 'המשתתפות', 'נבחרות', 'נבחרים', 'האונליין', 'האתר', 'הנבחרות']);

/**
 * A short word to recognize this voucher name next time (also used as a new type's name):
 * the brand in quotes, the shop after "בסניפי / ברשת / באתר…", or the start of the name
 * without the Hever prefix and prices.
 */
export function guessWord(title: string): string {
  const quoted = title.match(/(?:''|"|״|“|”)\s*([^'"״“”]{2,30}?)\s*(?:''|"|״|“|”)/);
  if (quoted) return quoted[1].trim();

  const place = title.match(
    /(?:בסניפי(?:\s+רשת)?|ברשת|בחנויות(?:\s+רשת)?|בקבוצת|באתר(?:\s+ובאפליקציית)?|באפליקציית)\s+([A-Za-z0-9&'.]+(?:\s+[A-Za-z0-9&'.]+)*|[^\s,\-–()]+)/,
  );
  if (place && !GENERIC.has(place[1])) return place[1].trim();

  const start = title
    .replace(/^\s*(?:שובר\s+)?(?:קבוע\s+)?(?:איתכם ולצידכם:?\s*)?(?:שובר\s+)?/, '')
    .split(/\s+ב-|\s+למימוש|[,(–]|\s-\s/)[0]
    .replace(/₪\s*\d[\d,.]*|\d[\d,.]*\s*₪/g, '')
    .replace(/\b20\d\d\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return start.split(' ').slice(0, 4).join(' ');
}

/** Gmail's web address for one message (opens in the browser's signed-in account). */
export function gmailLink(messageId: string) {
  return `https://mail.google.com/mail/#all/${encodeURIComponent(messageId)}`;
}

/** Adds one scan step's result into the running total. */
export function mergeScan(total: ScanResult, r: ScanResult) {
  r.added.forEach((a) => {
    const have = total.added.find((x) => x.type_id === a.type_id);
    if (have) have.count += a.count;
    else total.added.push({ ...a });
  });
  total.createdTypes.push(...r.createdTypes);
  total.archived += r.archived;
  total.skipped += r.skipped;
  total.scanned += r.scanned;
  total.pending = r.pending;
  total.remaining = r.remaining;
  total.total = r.total;
  return total;
}
