/**
 * Reading Hever ("חבר") voucher emails. Pure functions: no Google services, so tests can feed
 * them made-up emails.
 *
 * A Hever voucher email (from webmaster@icmega.org) looks like this:
 *   subject  "כרטיס ל<voucher name>" (Gmail cuts long subjects)
 *   body     a table: שם השובר | מספר שובר | תאריך רכישה
 *                     <full name> | סך הכל כמות: 1 | 13/11/26 13:46
 *   attached one PDF per voucher, named "a<CODE>.pdf"; the PDF's title is "code #a<CODE>",
 *            and its QR codes hold just the code.
 * The expiry is printed only inside a picture in the PDF, so it comes from the voucher type.
 */

/**
 * Voucher types the import knows without being taught: brands that come up often on Hever.
 *   auto: true   the scan creates the type from these values the first time one of its vouchers
 *                arrives and adds the voucher (Good Pharm, Carrefour);
 *   auto: false  suggested: the voucher waits as a suggestion, and the app offers to create the
 *                type from these values in one tap. Once the type exists (it carries the keywords
 *                as email_match), later vouchers of the brand are added by the scan.
 * Keywords are compared after hever_norm_ (no quote marks, punctuation as spaces): "מקדונלד'ס" is
 * written "מקדונלדס" and "H&M" is written "h m". Latin keywords must stand alone as words.
 * default_expiry '' = unknown (Hever prints the expiry only inside the PDF's picture).
 */
var HEVER_HINTS = [
  {
    key: 'good_pharm',
    auto: true,
    keywords: ['good pharm', 'goodpharm', 'גוד פארם', 'גודפארם'],
    name_he: 'גוד פארם',
    name_en: 'Good Pharm',
    color: '#16a34a',
    default_amount: 100,
    default_expiry: '2030-12-31',
  },
  {
    key: 'carrefour',
    auto: true,
    keywords: ['carrefour', 'קרפור'],
    name_he: 'קרפור',
    name_en: 'Carrefour',
    color: '#2563eb',
    default_amount: 300,
    default_expiry: '2030-12-31',
  },
  {
    key: 'movieland',
    auto: false,
    keywords: ['מובילנד', 'movieland'],
    name_he: 'מובילנד',
    name_en: 'Movieland',
    color: '#dc2626',
    default_amount: null,
    default_expiry: '',
  },
  {
    key: 'rami_levy',
    auto: false,
    keywords: ['רמי לוי', 'rami levy'],
    name_he: 'רמי לוי',
    name_en: 'Rami Levy',
    color: '#ea580c',
    default_amount: 300,
    default_expiry: '',
  },
  {
    key: 'mcdonalds',
    auto: false,
    keywords: ['מקדונלדס', 'mcdonalds', 'mcdonald s'],
    name_he: "מקדונלד'ס",
    name_en: "McDonald's",
    color: '#ca8a04',
    default_amount: null,
    default_expiry: '',
  },
  {
    key: 'neeman',
    auto: false,
    keywords: ['מאפה נאמן'],
    name_he: 'מאפה נאמן',
    name_en: "Ne'eman Bakery",
    color: '#92400e',
    default_amount: null,
    default_expiry: '',
  },
  {
    key: 'roladin',
    auto: false,
    keywords: ['רולדין', 'roladin'],
    name_he: 'רולדין',
    name_en: 'Roladin',
    color: '#be185d',
    default_amount: null,
    default_expiry: '',
  },
  {
    key: 'wolt',
    auto: false,
    keywords: ['wolt', 'וולט'],
    name_he: 'וולט',
    name_en: 'Wolt',
    color: '#0ea5e9',
    default_amount: 100,
    default_expiry: '',
  },
  {
    key: 'fox',
    auto: false,
    keywords: ['fox', 'פוקס'],
    name_he: 'פוקס',
    name_en: 'FOX',
    color: '#475569',
    default_amount: 50,
    default_expiry: '',
  },
  {
    key: 'spa_plus',
    auto: false,
    keywords: ['ספא פלוס', 'spa plus'],
    name_he: 'ספא פלוס',
    name_en: 'Spa Plus',
    color: '#a855f7',
    default_amount: 300,
    default_expiry: '',
  },
  {
    key: 'tlv_eat',
    auto: false,
    keywords: ['תל אביב eat', 'tel aviv eat'],
    name_he: 'תל אביב EAT',
    name_en: 'Tel Aviv EAT',
    color: '#f43f5e',
    default_amount: 45,
    default_expiry: '',
  },
  {
    key: 'mishloha',
    auto: false,
    keywords: ['משלוחה', 'mishloha'],
    name_he: 'משלוחה',
    name_en: 'Mishloha',
    color: '#10b981',
    default_amount: 50,
    default_expiry: '',
  },
  {
    key: 'dominos',
    auto: false,
    keywords: ['דומינוס', 'dominos'],
    name_he: "דומינו'ס",
    name_en: "Domino's",
    color: '#1d4ed8',
    default_amount: null,
    default_expiry: '',
  },
  {
    key: 'hm',
    auto: false,
    keywords: ['h m', 'hm'],
    name_he: 'H&M',
    name_en: 'H&M',
    color: '#e11d48',
    default_amount: null,
    default_expiry: '',
  },
  {
    key: 'pango',
    auto: false,
    keywords: ['פנגו', 'pango'],
    name_he: 'פנגו',
    name_en: 'Pango',
    color: '#7c3aed',
    default_amount: null,
    default_expiry: '',
  },
];

function hever_decodeEntities_(s) {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, function (_, n) {
      return String.fromCharCode(Number(n));
    })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) {
      return String.fromCharCode(parseInt(n, 16));
    })
    .replace(/&amp;/gi, '&');
}

function hever_clean_(s) {
  return hever_decodeEntities_(String(s || '').replace(/<[^>]*>/g, ' '))
    .replace(/[*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The text of every table cell, in order. Plain-text bodies ("| a | b |") work too. */
function hever_cells_(html, text) {
  var cells = [];
  var re = /<td[^>]*>([\s\S]*?)<\/td>/gi;
  var m;
  while ((m = re.exec(html || ''))) cells.push(hever_clean_(m[1]));
  if (!cells.length && text) {
    String(text)
      .split(/[|\n]/)
      .forEach(function (c) {
        c = hever_clean_(c);
        if (c) cells.push(c);
      });
  }
  return cells;
}

/** "a9900000001234.pdf" -> "9900000001234"; '' when the name has no code. */
function hever_codeFromName_(name) {
  var m = String(name || '').match(/^a?(\d{6,24})\.pdf$/i);
  return m ? m[1] : '';
}

/** Finds the code in the raw PDF (its title is "code #a<CODE>"); '' when it is not there. */
function hever_codeFromPdf_(raw) {
  var m = String(raw || '').match(/code #a?(\d{6,24})/);
  return m ? m[1] : '';
}

/**
 * The amount the voucher is worth: "70 ₪ למימוש 100 ₪" -> 100, "שובר בשווי 50 ₪" -> 50,
 * "שובר ב-25 ₪ למנה בעלות 45 ₪" -> 45; null when not stated.
 */
function hever_amount_(title) {
  var s = String(title || '');
  var res = [
    /למימוש\s*(?:₪\s*)?(\d[\d,]*(?:\.\d+)?)\s*([^\s\d]*)/,
    /בשווי\s*(?:של\s*)?(?:₪\s*)?(\d[\d,]*(?:\.\d+)?)\s*([^\s\d]*)/,
    /בעלות\s*(?:של\s*)?(?:₪\s*)?(\d[\d,]*(?:\.\d+)?)\s*([^\s\d]*)/,
  ];
  for (var i = 0; i < res.length; i++) {
    var m = s.match(res[i]);
    if (!m) continue;
    if (/^(ליטר|גרם|ג'|ק"ג|קג|מ"ל|%)/.test(m[2])) continue; // a size, not money
    var n = Number(m[1].replace(/,/g, ''));
    if (isFinite(n) && n > 0) return n;
  }
  return null;
}

/**
 * Reads one email. `msg` = { subject, html, text, attachments: [{ name, id }] }.
 * Returns { title, amount, quantity, purchasedAt, codes, unreadPdfs } where `unreadPdfs` lists the
 * attachments whose name had no code (the caller can read the code from the PDF itself).
 */
function hever_parse_(msg) {
  var cells = hever_cells_(msg.html, msg.text);
  var title = '';
  var quantity = 1;
  var purchasedAt = '';
  for (var i = 0; i < cells.length; i++) {
    var q = cells[i].match(/סך הכל כמות:?\s*(\d+)/);
    if (!q) continue;
    quantity = Number(q[1]) || 1;
    if (i > 0) title = cells[i - 1];
    var d = String(cells[i + 1] || '').match(/(\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4})/);
    if (d) purchasedAt = util_normalizeDate(d[1]) || '';
    break;
  }
  if (!title) {
    title = hever_clean_(msg.subject).replace(/^כרטיס\s*ל-?\s*/, '');
  }
  var codes = [];
  var unreadPdfs = [];
  (msg.attachments || []).forEach(function (a) {
    if (!/\.pdf$/i.test(a.name || '')) return;
    var code = hever_codeFromName_(a.name);
    if (code) {
      if (codes.indexOf(code) < 0) codes.push(code);
    } else {
      unreadPdfs.push(a);
    }
  });
  return {
    title: title.slice(0, 300),
    amount: hever_amount_(title),
    quantity: quantity,
    purchasedAt: purchasedAt,
    codes: codes,
    unreadPdfs: unreadPdfs,
  };
}

/* ---------- which voucher type an email belongs to ---------- */

/** Lowercase, no quote marks or niqqud, punctuation as spaces: "''מובילנד '' 2026" -> "מובילנד 2026". */
function hever_norm_(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[֑-ׇ׳״'"`´]/g, '')
    .replace(/[^a-z0-9א-ת]+/g, ' ')
    .trim();
}

/** Is `word` in `text` (both normalized)? Latin words must stand alone ("max" is not in "maximum"). */
function hever_has_(text, word) {
  if (!word || word.length < 2) return false;
  if (!/[a-z0-9]/.test(word)) return text.indexOf(word) >= 0;
  var at = (' ' + text + ' ').indexOf(' ' + word + ' ');
  if (at >= 0) return true;
  // A Latin word glued to Hebrew letters ("לFOX") still counts.
  var re = new RegExp('(^|[^a-z0-9])' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])');
  return re.test(text);
}

/** The words that mark an email as this type: its email_match words, then its names. */
function hever_typeWords_(type) {
  return String(type.email_match || '')
    .split(',')
    .concat([type.name_he, type.name_en])
    .map(hever_norm_)
    .filter(function (w) {
      return w.length >= 2;
    });
}

/**
 * The built-in hint for a normalized voucher name, or null. When two hints match, the longer
 * keyword wins (it says more), so the order of HEVER_HINTS does not matter; on equal length the
 * first hint in the list wins.
 */
function hever_hintFor_(text) {
  var best = null;
  var bestLen = 0;
  for (var i = 0; i < HEVER_HINTS.length; i++) {
    var h = HEVER_HINTS[i];
    for (var j = 0; j < h.keywords.length; j++) {
      var w = hever_norm_(h.keywords[j]);
      if (w.length > bestLen && hever_has_(text, w)) {
        best = h;
        bestLen = w.length;
      }
    }
  }
  return best;
}

/** A hint's keywords and names, normalized: a type carrying one of them is that hint's type. */
function hever_hintWords_(hint) {
  return hint.keywords.concat([hint.name_he, hint.name_en]).map(hever_norm_);
}

/** The first live type whose name or email_match is one of the hint's words; null when none. */
function hever_hintType_(hint, types) {
  var words = hever_hintWords_(hint);
  for (var i = 0; i < types.length; i++) {
    var t = types[i];
    if (t.deleted) continue;
    var own = hever_typeWords_(t);
    for (var j = 0; j < own.length; j++) {
      if (words.indexOf(own[j]) >= 0) return t;
    }
  }
  return null;
}

/**
 * Picks the voucher type for an email's voucher name.
 * Returns { type: <type row> | null, hint: <HEVER_HINTS entry> | null }:
 *   1. the type whose words appear in the name (longest word wins; a tie between types = unknown);
 *   2. else a built-in hint whose words match the name, mapped to the type that carries one of the
 *      hint's words as its name or email_match ({ type, hint }). This holds for suggested hints
 *      too: once there is a type named "Movieland", "מובילנד" vouchers go there;
 *   3. else the hint alone ({ type: null, hint }): the caller creates the type from it when the
 *      hint is `auto`, and otherwise offers it to the admin as a suggested type;
 *   4. else { type: null, hint: null }: unknown, to be suggested.
 */
function hever_matchType_(title, types) {
  var text = hever_norm_(title);
  var best = null;
  var bestLen = 0;
  var tie = false;
  types.forEach(function (t) {
    if (t.deleted) return;
    var len = 0;
    hever_typeWords_(t).forEach(function (w) {
      if (w.length > len && hever_has_(text, w)) len = w.length;
    });
    if (!len) return;
    if (len > bestLen) {
      best = t;
      bestLen = len;
      tie = false;
    } else if (len === bestLen && best && best.id !== t.id) {
      tie = true;
    }
  });
  var hint = hever_hintFor_(text);
  if (best && !tie) return { type: best, hint: hint };
  if (tie) return { type: null, hint: null };
  if (!hint) return { type: null, hint: null };
  return { type: hever_hintType_(hint, types), hint: hint };
}
