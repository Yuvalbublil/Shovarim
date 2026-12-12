/**
 * A small fake of the Gmail advanced service (Gmail.Users.Messages / Labels) for the fake Apps
 * Script runtime, plus made-up Hever voucher emails for `npm run dev`. Names and codes are FAKE.
 */

export interface FakeGmailMessage {
  id: string;
  from?: string;
  subject: string;
  html?: string;
  text?: string;
  /** `pdf` is the raw text of the attached PDF (only read when the name has no code). */
  attachments?: { name: string; pdf?: string }[];
  /** Full label names, e.g. 'שוברי חבר/שוברי חבר מנוצלים'. */
  labels?: string[];
  /** ISO date-time */
  date?: string;
  /** Return the body as bytes instead of a base64url string (both happen in Apps Script). */
  bytes?: boolean;
}

export interface FakeGmailState {
  messages: FakeGmailMessage[];
  /** Every call throws this message (e.g. a missing permission). */
  failWith?: string;
  /** Count of Messages.get calls, for tests. */
  gets?: number;
}

const HEVER_FROM = 'HEVER WebMaster <webmaster@icmega.org>';

function b64url(text: string, encoding: BufferEncoding = 'utf8') {
  return Buffer.from(text, encoding).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signedBytes(text: string) {
  return Array.from(Buffer.from(text, 'utf8')).map((b) => (b > 127 ? b - 256 : b));
}

/** Tiny Gmail search: from:(a OR b) / from:a, subject:word, has:attachment. Enough for the import's query. */
function matches(m: FakeGmailMessage, q: string) {
  const from = q.match(/from:\(([^)]*)\)/) || q.match(/from:(\S+)/);
  if (from) {
    const addrs = from[1].split(/\s+OR\s+/i).map((s) => s.trim().toLowerCase());
    if (!addrs.some((a) => (m.from || '').toLowerCase().includes(a))) return false;
  }
  const subject = q.match(/subject:(\S+)/);
  if (subject && !m.subject.includes(subject[1])) return false;
  if (/has:attachment/.test(q) && !(m.attachments || []).length) return false;
  const after = q.match(/after:(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (after && Date.parse(m.date || '2026-01-01T10:00:00Z') < Date.UTC(+after[1], +after[2] - 1, +after[3])) return false;
  return true;
}

export function createFakeGmail(state: FakeGmailState) {
  const labelNames = () => [...new Set(state.messages.flatMap((m) => m.labels || []))];
  const labelId = (name: string) => `Label_${labelNames().indexOf(name) + 1}`;
  const guard = () => {
    if (state.failWith) throw new Error(state.failWith);
  };
  const find = (id: string) => {
    const m = state.messages.find((x) => x.id === id);
    if (!m) throw new Error(`API call to gmail.users.messages.get failed with error: Requested entity was not found. (${id})`);
    return m;
  };

  return {
    Users: {
      Labels: {
        list(_user: string) {
          guard();
          return { labels: labelNames().map((name) => ({ id: labelId(name), name, type: 'user' })) };
        },
      },
      Messages: {
        list(_user: string, opts: { q?: string; labelIds?: string[]; maxResults?: number; pageToken?: string } = {}) {
          guard();
          let list = state.messages;
          if (opts.q) list = list.filter((m) => matches(m, opts.q!));
          if (opts.labelIds) list = list.filter((m) => opts.labelIds!.every((id) => (m.labels || []).some((l) => labelId(l) === id)));
          // Newest first, like Gmail.
          list = [...list].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          const start = Number(opts.pageToken || 0);
          const size = opts.maxResults || 100;
          const page = list.slice(start, start + size);
          const out: { messages?: { id: string; threadId: string }[]; nextPageToken?: string; resultSizeEstimate: number } = {
            resultSizeEstimate: list.length,
          };
          if (page.length) out.messages = page.map((m) => ({ id: m.id, threadId: m.id }));
          if (start + size < list.length) out.nextPageToken = String(start + size);
          return out;
        },
        get(_user: string, id: string, _opts: { format?: string } = {}) {
          guard();
          state.gets = (state.gets || 0) + 1;
          const m = find(id);
          const data = (text: string) => (m.bytes ? signedBytes(text) : b64url(text));
          const bodies = [];
          if (m.text !== undefined) {
            bodies.push({ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset="UTF-8"' }], body: { data: data(m.text) } });
          }
          if (m.html !== undefined) {
            bodies.push({ mimeType: 'text/html', headers: [{ name: 'Content-Type', value: 'text/html; charset="utf-8"' }], body: { data: data(m.html) } });
          }
          return {
            id: m.id,
            threadId: m.id,
            labelIds: (m.labels || []).map(labelId),
            internalDate: String(Date.parse(m.date || '2026-01-01T10:00:00Z')),
            payload: {
              mimeType: 'multipart/mixed',
              headers: [
                { name: 'Subject', value: m.subject },
                { name: 'From', value: m.from || '' },
              ],
              body: { size: 0 },
              parts: [
                { mimeType: 'multipart/alternative', filename: '', body: { size: 0 }, parts: bodies },
                ...(m.attachments || []).map((a, i) => ({
                  mimeType: 'application/octet-stream',
                  filename: a.name,
                  body: { attachmentId: `att_${m.id}_${i}`, size: 20000 },
                })),
              ],
            },
          };
        },
        Attachments: {
          get(_user: string, messageId: string, attachmentId: string) {
            guard();
            const m = find(messageId);
            const i = Number(attachmentId.split('_').pop());
            const a = (m.attachments || [])[i];
            if (!a) throw new Error('Invalid attachment id');
            return { size: 20000, data: b64url(a.pdf || '%PDF-1.4 (no title)', 'latin1') };
          },
        },
      },
    },
  };
}

/* ---------- made-up Hever emails ---------- */

/** The body of a Hever voucher email, in the same layout as the real ones. */
export function heverHtml(title: string, quantity: number, purchased: string) {
  return `
    <div dir="rtl"><div style="width:600px;margin:0 auto;">
      <table style="background-color: #fff; width: 100%;" cellpadding="10px"><tr><td style="background: #fff">
        <br />שלום ישראל ישראלי,<br /><br />
        לנוחותך, לדואר זה מצורף <b>שובר בר-קוד</b> עבור:<br /><br />
        <table style="background: #003a6a;" cellspacing="2px" cellpadding="10px">
          <tr>
            <td style="color:#fff;font-weight: bold;">שם השובר</td>
            <td style="color:#fff;font-weight: bold;">מספר שובר</td>
            <td style="color:#fff;font-weight:bold;">תאריך רכישה</td>
          </tr>
          <tr>
            <td style="background: #fff">${title}</td>
            <td style="background: #fff">סך הכל כמות: ${quantity}</td>
            <td style="background: #fff">${purchased}</td>
          </tr>
        </table>
        <br /><hr />
        לנוחותך מספר דרכים לצפייה ולמימוש השובר/ הכרטיס במקום האירוע או בבית העסק:
        <ul><li><b>&quot;חבר&quot; TICKETS </b> – לחיצה על הקישור שקיבלת בווטסאפ או במסרון.</li></ul>
        <div align="center">תודה ולהתראות,<br /><b>זהו דואר אוטומטי - אין להשיב לדואר !</b></div>
      </td></tr></table>
    </div></div>`;
}

/** One Hever voucher email. `code` '' attaches a PDF whose name has no code (the code is then inside it). */
export function heverMessage(
  id: string,
  title: string,
  code: string,
  opts: { date?: string; quantity?: number; labels?: string[]; pdfCode?: string } = {},
): FakeGmailMessage {
  const date = opts.date || '2026-11-13T11:46:25Z';
  const [y, mo, d] = date.slice(0, 10).split('-');
  const purchased = `${d}/${mo}/${y.slice(2)} 13:46`;
  return {
    id,
    from: HEVER_FROM,
    subject: `כרטיס ל${title}`.slice(0, 70),
    html: heverHtml(title.replace(/"/g, '&quot;'), opts.quantity || 1, purchased),
    attachments: [code ? { name: `a${code}.pdf` } : { name: 'voucher.pdf', pdf: `%PDF-1.4 /Title (code #a${opts.pdfCode || ''})` }],
    labels: opts.labels || ['שוברי חבר/שוברי חבר לא מנוצלים'],
    date,
  };
}

export const USED_LABEL = 'שוברי חבר/שוברי חבר מנוצלים';

export const TITLES = {
  goodPharm: 'איתכם ולצידכם: 70 ₪ למימוש 100 ₪ בסניפי רשת GOOD PHARM',
  carrefour: 'שובר קבוע איתכם ולצידכם ב-250 ₪ למימוש 300 ₪ בסניפי קרפור ובאתר האונליין',
  carrefourOld: 'איתכם ולצידכם: שובר ₪300 למימוש ₪400 בסניפי קרפור ומגה בעיר',
  movie: "שובר יחיד לסרט קולנוע רגיל ''מובילנד '' 2026",
  popcorn: "שובר פופקורן (בגודל בינוני) ושתייה ''מובילנד '' 2026",
  ramiLevy: 'איתכם ולצידכם: התו המלא רמי לוי ב-250 ₪ למימוש 300 ₪ - אופן מימוש בהצגת ברקוד',
  water: 'שובר איתכם ולצידכם: שישיית מי עדן מוגזים ב-6 ₪, למימוש בסניפי הרשתות',
  wolt: 'איתכם ולצידכם: שובר ב-60 ₪ למימוש 100 ₪ באתר ובאפליקציית WOLT',
};

/**
 * Demo mailbox for `npm run dev`. All codes are FAKE. Good Pharm and Carrefour are added by the
 * scan; Movieland, Rami Levy and Wolt wait as suggestions with a one-tap type; the water has none.
 */
export function demoGmail(): FakeGmailState {
  return {
    messages: [
      heverMessage('m01', TITLES.goodPharm, '9900000000011', { date: '2026-11-13T11:46:25Z' }),
      heverMessage('m02', TITLES.goodPharm, '9900000000028', { date: '2026-11-13T11:46:26Z' }),
      heverMessage('m03', TITLES.carrefour, '9900000000035', { date: '2026-07-30T17:35:59Z' }),
      heverMessage('m04', TITLES.carrefourOld, '9900000000042', { date: '2026-01-20T09:00:00Z', labels: [USED_LABEL] }),
      heverMessage('m05', TITLES.movie, '9900000000059', { date: '2026-09-01T18:00:00Z' }),
      heverMessage('m06', TITLES.movie, '9900000000066', { date: '2026-09-01T18:00:01Z' }),
      heverMessage('m07', TITLES.popcorn, '9900000000073', { date: '2026-08-23T17:53:33Z' }),
      heverMessage('m08', TITLES.ramiLevy, '9900000000080', { date: '2026-04-15T10:00:00Z' }),
      heverMessage('m09', TITLES.water, '', { date: '2026-08-02T08:00:00Z', pdfCode: '9900000000097' }),
      heverMessage('m12', TITLES.wolt, '9900000000103', { date: '2026-10-12T19:20:00Z' }),
      {
        id: 'm10',
        from: HEVER_FROM,
        subject: 'Your order(120000000) from Hvr',
        text: 'אישור הזמנה. מספר הזמנה: 120000000 (אישור הזמנה זה אינו מהווה קוד עסקה למימוש שוברים)',
        date: '2026-08-23T17:53:30Z',
      },
      {
        id: 'm11',
        from: 'shop@example.com',
        subject: 'כרטיס מתנה',
        html: '<p>Not from Hever</p>',
        attachments: [{ name: 'a1234567890123.pdf' }],
        date: '2026-10-01T10:00:00Z',
      },
    ],
  };
}
