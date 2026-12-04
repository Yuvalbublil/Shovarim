/**
 * Import Hever vouchers from the sheet owner's Gmail (the web app runs as the owner).
 * Uses the Gmail advanced service with read-only access (appsscript.json).
 *
 * A scan reads the Hever voucher emails it has not seen yet. Vouchers of a known type are added
 * at once; the rest wait in the EmailImports tab as suggestions until an admin picks a type or
 * ignores them. A suggestion of a suggested built-in brand (HEVER_HINTS with auto: false) can be
 * added in one tap, which creates that type. Emails with the "used" label become archived vouchers.
 * An admin can also mark a suggestion as used (status "used"): it is dismissed without adding a
 * voucher, and can be put back. Scans never touch used or ignored rows again.
 */

var GMAIL_HEVER_QUERY = 'from:(webmaster@icmega.org OR webmaster@icmega.co.il) subject:כרטיס has:attachment';
/** Gmail label (full name) that marks a Hever voucher as used. */
var GMAIL_USED_LABEL = 'שוברי חבר/שוברי חבר מנוצלים';
/** Emails read per scan call; the app calls again while some remain. */
var GMAIL_BATCH = 40;
/** Suggestions one gmailResolve call may act on (the app sends larger lists in parts). */
var GMAIL_RESOLVE_MAX = 1000;

/* ---------- Gmail access ---------- */

/** Runs a Gmail call and turns "not connected" failures into one error the app can explain. */
function gmail_call_(fn) {
  if (typeof Gmail === 'undefined') {
    throw new ApiError('gmail_unavailable', 'The Gmail service is not turned on in this script (update appsscript.json)');
  }
  try {
    return fn();
  } catch (err) {
    var msg = String((err && err.message) || err);
    if (/permission|scope|authori[sz]|not been used|disabled|not enabled|access/i.test(msg)) {
      throw new ApiError('gmail_unavailable', msg);
    }
    throw new ApiError('gmail_error', msg);
  }
}

function gmail_listIds_(params) {
  var ids = [];
  var pageToken = null;
  do {
    var q = Object.assign({ maxResults: 500 }, params);
    if (pageToken) q.pageToken = pageToken;
    var res = gmail_call_(function () {
      return Gmail.Users.Messages.list('me', q);
    });
    (res.messages || []).forEach(function (m) {
      ids.push(m.id);
    });
    pageToken = res.nextPageToken || null;
  } while (pageToken && ids.length < 5000);
  return ids;
}

/** Message ids carrying the "used" label (none when the label does not exist). */
function gmail_usedIds_() {
  var labels =
    gmail_call_(function () {
      return Gmail.Users.Labels.list('me');
    }).labels || [];
  var label = null;
  for (var i = 0; i < labels.length; i++) if (labels[i].name === GMAIL_USED_LABEL) label = labels[i];
  var used = {};
  if (label) {
    gmail_listIds_({ labelIds: [label.id] }).forEach(function (id) {
      used[id] = true;
    });
  }
  return used;
}

/** Body data from the advanced service: a base64url string or bytes, depending on the runtime. */
function gmail_bytes_(data) {
  if (data === null || data === undefined || data === '') return [];
  if (typeof data !== 'string') return data;
  var s = data.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Utilities.base64Decode(s);
}

function gmail_text_(data, charset) {
  var bytes = gmail_bytes_(data);
  if (!bytes.length) return '';
  return Utilities.newBlob(bytes).getDataAsString(charset || 'UTF-8');
}

function gmail_header_(headers, name) {
  for (var i = 0; i < (headers || []).length; i++) {
    if (String(headers[i].name).toLowerCase() === name) return String(headers[i].value || '');
  }
  return '';
}

/** One message as { id, subject, html, text, attachments: [{ name, id }], date } */
function gmail_message_(id) {
  var msg = gmail_call_(function () {
    return Gmail.Users.Messages.get('me', id, { format: 'full' });
  });
  var out = { id: id, subject: '', html: '', text: '', attachments: [], date: '' };
  var payload = msg.payload || {};
  out.subject = gmail_header_(payload.headers, 'subject');
  if (msg.internalDate) out.date = util_normalizeDate(new Date(Number(msg.internalDate))) || '';
  var walk = function (part) {
    var body = part.body || {};
    if (part.filename) {
      out.attachments.push({ name: part.filename, id: body.attachmentId || '' });
    } else if (part.mimeType === 'text/html' || part.mimeType === 'text/plain') {
      var cs = (gmail_header_(part.headers, 'content-type').match(/charset="?([\w-]+)/i) || [])[1];
      var t = gmail_text_(body.data, cs);
      if (part.mimeType === 'text/html') out.html += t;
      else out.text += t;
    }
    (part.parts || []).forEach(walk);
  };
  walk(payload);
  return out;
}

/** Reads the code from the PDF itself, for attachments whose name has none. */
function gmail_codeFromAttachment_(messageId, attachmentId) {
  if (!attachmentId) return '';
  var att = gmail_call_(function () {
    return Gmail.Users.Messages.Attachments.get('me', messageId, attachmentId);
  });
  return hever_codeFromPdf_(gmail_text_(att.data, 'ISO-8859-1'));
}

/** The vouchers in one email: [{ message_id, code, title, amount, quantity, purchased_at }]. */
function gmail_read_(id) {
  var m = gmail_message_(id);
  var p = hever_parse_(m);
  var codes = p.codes.slice();
  p.unreadPdfs.forEach(function (a) {
    var code = gmail_codeFromAttachment_(id, a.id);
    if (code && codes.indexOf(code) < 0) codes.push(code);
  });
  var base = {
    message_id: id,
    title: p.title,
    amount: p.amount,
    quantity: p.quantity,
    purchased_at: p.purchasedAt || m.date,
  };
  if (!codes.length) return [Object.assign({ code: '' }, base)];
  return codes.map(function (code) {
    return Object.assign({ code: code }, base);
  });
}

/* ---------- vouchers from imports ---------- */

function gmail_requireTab_() {
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('EmailImports')) {
    throw new ApiError('setup_needed', 'Run Shovarim ▸ Setup / repair in the sheet first');
  }
}

function gmail_hintOf_(title) {
  return hever_hintFor_(hever_norm_(title));
}

/** "13/11/2026" from "2026-11-13". */
function gmail_dmy_(iso) {
  var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}

/**
 * Adds the voucher of one import row (or links the voucher that already has its code).
 * `ctx` = { member, vouchers } where `vouchers` is the Vouchers tab, read once.
 * Returns the voucher, with `_existed` set when it was already there.
 */
function gmail_addVoucher_(ctx, row, type, groupId) {
  var norm = vouchers_normCode_(row.code);
  for (var i = 0; i < ctx.vouchers.length; i++) {
    var v = ctx.vouchers[i];
    if (v.status === 'deleted' || v.group_id !== groupId || v.type_id !== type.id) continue;
    if (vouchers_normCode_(v.code) === norm) return Object.assign({ _existed: true }, v);
  }
  var hint = gmail_hintOf_(row.title);
  var amount = row.amount !== null && row.amount !== undefined && row.amount !== '' ? row.amount : null;
  if (amount === null && type.default_amount !== null && type.default_amount !== undefined && type.default_amount !== '') {
    amount = Number(type.default_amount);
  }
  if (amount === null && hint) amount = hint.default_amount;
  var expiry = type.default_expiry || (hint ? hint.default_expiry : '') || '';
  var notes = ['חבר', row.title];
  if (row.purchased_at) notes.push('נרכש ' + gmail_dmy_(row.purchased_at));
  if (row.quantity > 1) notes.push('כמות ' + row.quantity);
  var now = util_nowIso();
  var voucher = {
    id: util_newId('v'),
    group_id: groupId,
    type_id: type.id,
    code: row.code,
    pin: '',
    balance: amount,
    original_amount: amount,
    expiry: util_normalizeDate(expiry) || '',
    link: '',
    notes: notes.join(' · ').slice(0, 2000),
    status: row.used ? 'archived' : 'active',
    source: 'email',
    created_by: ctx.member.id,
    created_at: now,
    updated_by: ctx.member.id,
    updated_at: now,
    last_checked_at: '',
    barcode_format: 'qr_code', // Hever prints the code as a QR, and that is what the shops scan
  };
  db_insert('Vouchers', voucher);
  ctx.vouchers.push(voucher);
  // The code stays out of History (codes are secrets); the note says where it came from.
  vouchers_log_(ctx.member, voucher.id, 'import_email', amount, amount, row.purchased_at || util_todayIso(), 'Gmail');
  return voucher;
}

/**
 * Creates a type from a built-in hint the first time one is needed: by the scan for the auto
 * hints (Good Pharm, Carrefour), by the admin's one tap for the suggested ones. Its email_match is
 * the hint's keywords, so the next scans add the brand's vouchers by themselves.
 */
function gmail_typeFromHint_(member, hint, types) {
  var now = util_nowIso();
  var t = {
    id: util_newId('t'),
    name_he: hint.name_he,
    name_en: hint.name_en,
    balance_url: '',
    url_per_voucher: false,
    color: hint.color,
    notes: '',
    provider_key: '',
    created_by: member.id,
    created_at: now,
    updated_at: now,
    deleted: false,
    default_amount: hint.default_amount,
    default_expiry: hint.default_expiry,
    email_match: hint.keywords.join(', '),
  };
  db_insert('Types', t);
  types.push(t);
  return t;
}

function gmail_item_(row) {
  return db_clean(row);
}

/** A hint's type was deleted on purpose: do not bring it back. */
function gmail_hintDeleted_(hint, types) {
  var words = hever_hintWords_(hint);
  return types.some(function (t) {
    return (
      t.deleted &&
      hever_typeWords_(t).some(function (w) {
        return words.indexOf(w) >= 0;
      })
    );
  });
}

/**
 * The suggested type for a waiting voucher name, as the app shows it: { key, name_he, name_en,
 * color, default_amount, default_expiry, keywords }, or null (no hint, or its type was deleted).
 * Worked out on every read, so suggestions saved before a hint existed get it too.
 */
function gmail_suggestedHint_(title, types) {
  var hint = hever_matchType_(title, types).hint;
  if (!hint || gmail_hintDeleted_(hint, types)) return null;
  return {
    key: hint.key,
    name_he: hint.name_he,
    name_en: hint.name_en,
    color: hint.color,
    default_amount: hint.default_amount,
    default_expiry: hint.default_expiry,
    keywords: hint.keywords.slice(),
  };
}

/** A waiting (or ignored, or used) suggestion for the app, with its suggested type. */
function gmail_suggestion_(row, types) {
  var item = gmail_item_(row);
  item.hint = gmail_suggestedHint_(row.title, types);
  return item;
}

function gmail_hintByKey_(key) {
  for (var i = 0; i < HEVER_HINTS.length; i++) {
    if (HEVER_HINTS[i].key === key) return HEVER_HINTS[i];
  }
  return null;
}

/* ---------- actions (admins only) ---------- */

/**
 * Reads new Hever emails and imports them into `group_id`. Gmail is read outside the script
 * lock; the sheet is written under it.
 */
function action_gmailScan(member, p) {
  auth_requireAdmin(member);
  gmail_requireTab_();
  var groupId = util_str(p.group_id, 'group_id', { max: 40 }) || member.groupIds[0] || '';
  if (!groupId) throw new ApiError('forbidden', 'You are not a member of any group');
  auth_requireGroup(member, groupId);

  var ids = gmail_listIds_({ q: GMAIL_HEVER_QUERY });
  var used = gmail_usedIds_();
  var seen = {};
  db_readAll('EmailImports').forEach(function (r) {
    seen[r.message_id] = true;
  });
  var fresh = ids.filter(function (id) {
    return !seen[id];
  });
  var batch = fresh.slice(0, GMAIL_BATCH);
  var found = [];
  batch.forEach(function (id) {
    found = found.concat(gmail_read_(id));
  });

  return api_withLock_(function () {
    var rows = db_readAll('EmailImports');
    var have = {};
    rows.forEach(function (r) {
      have[r.message_id + '|' + r.code] = true;
    });
    var types = db_readAll('Types');
    var ctx = { member: member, vouchers: db_readAll('Vouchers') };
    var now = util_nowIso();
    var added = {};
    var createdTypes = [];
    var archived = 0;
    var skipped = 0;

    var place = function (row) {
      var match = hever_matchType_(row.title, types);
      var type = match.type;
      // Only the auto hints create their type unasked. A suggested hint's voucher waits for the
      // admin, who may not want that brand in the wallet at all.
      if (!type && match.hint && match.hint.auto && !gmail_hintDeleted_(match.hint, types)) {
        type = gmail_typeFromHint_(member, match.hint, types);
        createdTypes.push(db_clean(type));
      }
      if (!type) return null;
      var v = gmail_addVoucher_(ctx, row, type, row.group_id || groupId);
      if (!v._existed) {
        added[type.id] = (added[type.id] || 0) + 1;
        if (v.status === 'archived') archived++; // its email has the "used" label
      }
      return { type: type, voucher: v };
    };

    // New emails.
    found.forEach(function (f) {
      if (have[f.message_id + '|' + f.code]) return;
      have[f.message_id + '|' + f.code] = true;
      var row = Object.assign({}, f, {
        id: util_newId('e'),
        used: !!used[f.message_id],
        status: 'pending',
        type_id: '',
        voucher_id: '',
        group_id: groupId,
        scanned_at: now,
        resolved_by: '',
        resolved_at: '',
      });
      if (!row.code) {
        row.status = 'nocode';
        skipped++;
      } else {
        var r = place(row);
        if (r) {
          row.status = 'added';
          row.type_id = r.type.id;
          row.voucher_id = r.voucher.id;
          row.resolved_by = member.id;
          row.resolved_at = now;
        }
      }
      db_insert('EmailImports', row);
    });

    // Earlier emails: suggestions a newly taught type now recognizes, and vouchers marked used since.
    // Only pending rows are matched again; ignored and used ones stay as the admin left them.
    rows.forEach(function (row) {
      var isUsed = !!used[row.message_id];
      var patch = {};
      if (isUsed && !row.used) patch.used = true;
      if (row.status === 'pending' && row.code) {
        var r = place(Object.assign({}, row, patch));
        if (r) {
          patch.status = 'added';
          patch.type_id = r.type.id;
          patch.voucher_id = r.voucher.id;
          patch.resolved_by = member.id;
          patch.resolved_at = now;
        }
      } else if (row.status === 'added' && patch.used) {
        for (var i = 0; i < ctx.vouchers.length; i++) {
          var v = ctx.vouchers[i];
          if (v.id !== row.voucher_id || v.status !== 'active') continue;
          ctx.vouchers[i] = db_update('Vouchers', v, { status: 'archived', updated_by: member.id, updated_at: now });
          vouchers_log_(member, v.id, 'archive', null, v.balance, util_todayIso(), 'Gmail');
          archived++;
        }
      }
      if (Object.keys(patch).length) db_update('EmailImports', row, patch);
    });

    var all = db_readAll('EmailImports');
    return {
      added: Object.keys(added).map(function (id) {
        return { type_id: id, count: added[id] };
      }),
      createdTypes: createdTypes,
      archived: archived,
      skipped: skipped,
      pending: all.filter(function (r) {
        return r.status === 'pending';
      }).length,
      scanned: batch.length,
      remaining: fresh.length - batch.length,
      total: ids.length,
    };
  });
}

/** Suggestions waiting for a type, and the ones that were ignored or marked used; each with its suggested type (`hint`). */
function action_gmailImports(member) {
  auth_requireAdmin(member);
  gmail_requireTab_();
  var types = db_readAll('Types');
  var items = db_readAll('EmailImports')
    .filter(function (r) {
      return (r.status === 'pending' || r.status === 'ignored' || r.status === 'used') && auth_inGroup(member, r.group_id);
    })
    .map(function (r) {
      return gmail_suggestion_(r, types);
    });
  return { items: items, usedLabel: GMAIL_USED_LABEL };
}

/**
 * Acts on suggestions: { ids, action: 'add' | 'ignore' | 'restore' | 'used' | 'unuse', type_id?, hint?, group_id?, remember? }.
 * 'ignore' / 'used' dismiss waiting suggestions (no voucher is added); 'restore' / 'unuse' put them back.
 * Up to GMAIL_RESOLVE_MAX ids per call, so "mark all as used" can send the whole list at once.
 * 'add' files them under `type_id`; `remember` (a word from the name) is added to the type's
 * email_match so the next scan recognizes such vouchers by itself.
 * Or 'add' with `hint` (a HEVER_HINTS key) instead of `type_id`: files them under that built-in
 * type, created from the hint when there is none yet; `remember` is not needed, the hint's
 * keywords already are the type's email words. The type comes back in `type`.
 */
function action_gmailResolve(member, p) {
  auth_requireAdmin(member);
  gmail_requireTab_();
  var action = p.action;
  if (['add', 'ignore', 'restore', 'used', 'unuse'].indexOf(action) < 0) throw new ApiError('invalid', 'action: unknown', { field: 'action', reason: 'unknown' });
  if (!Array.isArray(p.ids) || !p.ids.length || p.ids.length > GMAIL_RESOLVE_MAX) {
    throw new ApiError('invalid', 'ids: required', { field: 'ids', reason: 'required' });
  }
  var wanted = {};
  p.ids.forEach(function (id) {
    wanted[String(id)] = true;
  });
  var rows = db_readAll('EmailImports').filter(function (r) {
    return wanted[r.id] && auth_inGroup(member, r.group_id);
  });
  var now = util_nowIso();
  var out = { items: [], vouchers: [], type: null };

  var moves = { ignore: ['pending', 'ignored'], restore: ['ignored', 'pending'], used: ['pending', 'used'], unuse: ['used', 'pending'] };
  if (moves[action]) {
    var from = moves[action][0];
    var to = moves[action][1];
    // The app puts these items in place of its copies, so they keep their suggested type.
    var allTypes = db_readAll('Types');
    rows.forEach(function (r) {
      if (r.status !== from) return;
      out.items.push(gmail_suggestion_(db_update('EmailImports', r, { status: to, resolved_by: member.id, resolved_at: now }), allTypes));
    });
    return out;
  }

  var typeId = util_str(p.type_id, 'type_id', { max: 40 });
  var hintKey = util_str(p.hint, 'hint', { max: 40 });
  if (!typeId && !hintKey) throw new ApiError('invalid', 'type_id: required', { field: 'type_id', reason: 'required' });
  if (typeId && hintKey) throw new ApiError('invalid', 'hint: not_with_type_id', { field: 'hint', reason: 'not_with_type_id' });
  var groupId = util_str(p.group_id, 'group_id', { max: 40 });
  if (groupId) auth_requireGroup(member, groupId);
  var type;
  if (hintKey) {
    var hint = gmail_hintByKey_(hintKey);
    if (!hint) throw new ApiError('invalid', 'hint: unknown', { field: 'hint', reason: 'unknown' });
    // The admin asked for this type, so it is created even if an earlier one was deleted.
    var types = db_readAll('Types');
    type = hever_hintType_(hint, types) || gmail_typeFromHint_(member, hint, types);
    out.type = db_clean(type);
  } else {
    type = types_find_(typeId, false);
  }
  var remember = hintKey ? '' : util_str(p.remember, 'remember', { max: 100 });
  if (remember) {
    var words = types_cleanMatch_((type.email_match ? type.email_match + ', ' : '') + remember);
    if (words.length > 300) throw new ApiError('invalid', 'remember: too_long', { field: 'remember', reason: 'too_long' });
    if (words !== type.email_match) type = db_update('Types', type, { email_match: words, updated_at: now });
    out.type = db_clean(type);
  }
  var ctx = { member: member, vouchers: db_readAll('Vouchers') };
  rows.forEach(function (r) {
    if (r.status !== 'pending' || !r.code) return;
    var g = groupId || r.group_id;
    auth_requireGroup(member, g);
    var v = gmail_addVoucher_(ctx, r, type, g);
    if (!v._existed) out.vouchers.push(db_clean(v));
    out.items.push(
      gmail_item_(
        db_update('EmailImports', r, {
          status: 'added',
          type_id: type.id,
          voucher_id: v.id,
          group_id: g,
          resolved_by: member.id,
          resolved_at: now,
        })
      )
    );
  });
  return out;
}

/** Sheet menu: asks Google for Gmail access (the first run shows the approval screen). */
function menu_gmail() {
  var ui = SpreadsheetApp.getUi();
  setup_ensureTabs();
  try {
    var n = gmail_listIds_({ q: GMAIL_HEVER_QUERY }).length;
    ui.alert(
      'Gmail connected ✔\n\nFound ' +
        n +
        ' Hever voucher emails.\nIn the app: Settings ▸ Import from Gmail ▸ Scan Gmail.'
    );
  } catch (err) {
    ui.alert('Gmail is not connected yet:\n\n' + ((err && err.message) || err) + '\n\nSee docs/SETUP.md ▸ Hever import from Gmail.');
  }
}
