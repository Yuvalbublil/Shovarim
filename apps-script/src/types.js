/**
 * Voucher types catalog (Good Pharm, Buyme, …), shared by every group.
 * Anyone can add a type; editing and deleting are admin-only.
 */

function types_find_(id, allowDeleted) {
  var all = db_readAll('Types');
  for (var i = 0; i < all.length; i++) {
    if (all[i].id === id && (allowDeleted || !all[i].deleted)) return all[i];
  }
  throw new ApiError('not_found', 'Voucher type not found');
}

function types_normName_(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function types_assertUniqueName_(nameHe, nameEn, exceptId) {
  var wanted = [types_normName_(nameHe), types_normName_(nameEn)].filter(Boolean);
  var all = db_readAll('Types');
  for (var i = 0; i < all.length; i++) {
    var t = all[i];
    if (t.deleted || t.id === exceptId) continue;
    var names = [types_normName_(t.name_he), types_normName_(t.name_en)].filter(Boolean);
    for (var j = 0; j < wanted.length; j++) {
      if (names.indexOf(wanted[j]) >= 0) {
        throw new ApiError('duplicate', 'A voucher type with this name already exists', { id: t.id });
      }
    }
  }
}

/** "GOOD PHARM ,  גוד פארם," -> "GOOD PHARM, גוד פארם": trimmed, comma-separated, no empty or repeated words. */
function types_cleanMatch_(s) {
  var seen = {};
  return String(s || '')
    .split(/[,\n]/)
    .map(function (w) {
      return w.replace(/\s+/g, ' ').trim();
    })
    .filter(function (w) {
      var k = w.toLowerCase();
      if (!w || seen[k]) return false;
      seen[k] = true;
      return true;
    })
    .join(', ');
}

/** Validates the editable fields present in `p`. */
function types_fields_(p) {
  var f = {};
  if (util_has(p, 'name_he')) f.name_he = util_str(p.name_he, 'name_he', { max: 80 });
  if (util_has(p, 'name_en')) f.name_en = util_str(p.name_en, 'name_en', { max: 80 });
  if (util_has(p, 'balance_url')) f.balance_url = util_url(p.balance_url, 'balance_url');
  if (util_has(p, 'url_per_voucher')) f.url_per_voucher = util_bool(p.url_per_voucher);
  if (util_has(p, 'color')) f.color = util_color(p.color);
  if (util_has(p, 'notes')) f.notes = util_str(p.notes, 'notes', { max: 1000 });
  if (util_has(p, 'default_amount')) f.default_amount = util_amount(p.default_amount, 'default_amount', { nullable: true });
  if (util_has(p, 'default_expiry')) f.default_expiry = util_date(p.default_expiry, 'default_expiry');
  if (util_has(p, 'email_match')) f.email_match = types_cleanMatch_(util_str(p.email_match, 'email_match', { max: 300 }));
  return f;
}

function action_addType(member, p) {
  var f = types_fields_(p);
  if (!f.name_he && !f.name_en) throw new ApiError('invalid', 'name: required', { field: 'name', reason: 'required' });
  types_assertUniqueName_(f.name_he, f.name_en, null);
  var now = util_nowIso();
  var t = {
    id: util_newId('t'),
    name_he: f.name_he || '',
    name_en: f.name_en || '',
    balance_url: f.balance_url || '',
    url_per_voucher: !!f.url_per_voucher,
    color: f.color || '',
    notes: f.notes || '',
    provider_key: '',
    created_by: member.id,
    created_at: now,
    updated_at: now,
    deleted: false,
    default_amount: f.default_amount === undefined ? null : f.default_amount,
    default_expiry: f.default_expiry || '',
    email_match: f.email_match || '',
  };
  db_insert('Types', t);
  return { type: db_clean(t) };
}

function action_updateType(member, p) {
  auth_requireAdmin(member);
  var t = types_find_(util_str(p.id, 'id', { required: true, max: 40 }), false);
  var f = types_fields_(p.patch || {});
  var nameHe = util_has(f, 'name_he') ? f.name_he : t.name_he;
  var nameEn = util_has(f, 'name_en') ? f.name_en : t.name_en;
  if (!nameHe && !nameEn) throw new ApiError('invalid', 'name: required', { field: 'name', reason: 'required' });
  types_assertUniqueName_(nameHe, nameEn, t.id);
  f.updated_at = util_nowIso();
  return { type: db_clean(db_update('Types', t, f)) };
}

function action_deleteType(member, p) {
  auth_requireAdmin(member);
  var t = types_find_(util_str(p.id, 'id', { required: true, max: 40 }), false);
  // Soft delete: existing vouchers keep showing the type's name.
  return { type: db_clean(db_update('Types', t, { deleted: true, updated_at: util_nowIso() })) };
}
