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
 * Voucher types the import knows without being taught. When no type in the sheet matches, the
 * import creates the type from these values.
 */
var HEVER_HINTS = [
  {
    key: 'good_pharm',
    keywords: ['good pharm', 'goodpharm', 'גוד פארם', 'גודפארם'],
    name_he: 'גוד פארם',
    name_en: 'Good Pharm',
    color: '#16a34a',
    default_amount: 100,
    default_expiry: '2030-12-31',
  },
  {
    key: 'carrefour',
    keywords: ['carrefour', 'קרפור'],
    name_he: 'קרפור',
    name_en: 'Carrefour',
    color: '#2563eb',
    default_amount: 300,
    default_expiry: '2030-12-31',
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

/** The amount the voucher is worth: "70 ₪ למימוש 100 ₪" -> 100, "שובר בשווי 50 ₪" -> 50; null when not stated. */
function hever_amount_(title) {
  var s = String(title || '');
  var res = [/למימוש\s*(?:₪\s*)?(\d[\d,]*(?:\.\d+)?)\s*([^\s\d]*)/, /בשווי\s*(?:של\s*)?(?:₪\s*)?(\d[\d,]*(?:\.\d+)?)\s*([^\s\d]*)/];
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

function hever_hintFor_(text) {
  for (var i = 0; i < HEVER_HINTS.length; i++) {
    var h = HEVER_HINTS[i];
    for (var j = 0; j < h.keywords.length; j++) {
      if (hever_has_(text, hever_norm_(h.keywords[j]))) return h;
    }
  }
  return null;
}

/**
 * Picks the voucher type for an email's voucher name.
 * Returns { type: <type row> | null, hint: <HEVER_HINTS entry> | null }:
 *   1. the type whose words appear in the name (longest word wins; a tie between types = unknown);
 *   2. else a built-in hint whose words match the name, mapped to the type that carries one of the
 *      hint's words as its name or email_match ({ type, hint });
 *   3. else the hint alone ({ type: null, hint }): the caller may create the type from it;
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
  var words = hint.keywords.map(hever_norm_);
  for (var i = 0; i < types.length; i++) {
    var t = types[i];
    if (t.deleted) continue;
    var own = hever_typeWords_(t);
    for (var j = 0; j < own.length; j++) {
      if (words.indexOf(own[j]) >= 0) return { type: t, hint: hint };
    }
  }
  return { type: null, hint: hint };
}
