/** Vouchers and their balance history. Every voucher belongs to one group. */

var VOUCHER_EDITABLE = ['type_id', 'code', 'pin', 'original_amount', 'expiry', 'link', 'notes', 'group_id', 'barcode_format'];

/** Barcode formats the app can show at the register (names as the app's scanner reports them). */
var BARCODE_FORMATS = [
  'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar',
  'qr_code', 'data_matrix', 'pdf417', 'aztec',
];

/** A known format name, or '' (= the app picks one) for anything else. */
function vouchers_barcodeFormat_(value) {
  var f = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  return BARCODE_FORMATS.indexOf(f) >= 0 ? f : '';
}

function vouchers_find_(member, id) {
  var all = db_readAll('Vouchers');
  for (var i = 0; i < all.length; i++) {
    var v = all[i];
    if (v.id === id && v.status !== 'deleted') {
      // Same answer for "missing" and "not yours", so ids of other groups leak nothing.
      if (!auth_inGroup(member, v.group_id)) break;
      return v;
    }
  }
  throw new ApiError('not_found', 'Voucher not found');
}

function vouchers_log_(member, voucherId, kind, amount, balanceAfter, date, note) {
  var h = {
    id: util_newId('h'),
    voucher_id: voucherId,
    kind: kind,
    amount: amount === undefined ? null : amount,
    balance_after: balanceAfter === undefined ? null : balanceAfter,
    date: date || util_todayIso(),
    note: note || '',
    member_id: member.id,
    at: util_nowIso(),
  };
  db_insert('History', h);
  return h;
}

function vouchers_normCode_(code) {
  return String(code).replace(/[\s\-]/g, '').toLowerCase();
}

/** Same code + same type + same group = probably the same voucher entered twice. */
function vouchers_assertNoDuplicate_(groupId, typeId, code, exceptId) {
  var norm = vouchers_normCode_(code);
  var all = db_readAll('Vouchers');
  for (var i = 0; i < all.length; i++) {
    var v = all[i];
    if (v.status === 'deleted' || v.id === exceptId || v.group_id !== groupId || v.type_id !== typeId) continue;
    if (vouchers_normCode_(v.code) === norm) {
      throw new ApiError('duplicate', 'A voucher with this code already exists', { id: v.id });
    }
  }
}

/** Validates the editable fields present in `p` (balance is changed only via use/setBalance). */
function vouchers_fields_(member, p) {
  var f = {};
  if (util_has(p, 'group_id')) {
    f.group_id = util_str(p.group_id, 'group_id', { required: true, max: 40 });
    auth_requireGroup(member, f.group_id);
  }
  if (util_has(p, 'type_id')) {
    f.type_id = types_find_(util_str(p.type_id, 'type_id', { required: true, max: 40 }), false).id;
  }
  if (util_has(p, 'code')) f.code = util_str(p.code, 'code', { required: true, max: 200 });
  if (util_has(p, 'pin')) f.pin = util_str(p.pin, 'pin', { max: 50 });
  if (util_has(p, 'original_amount')) f.original_amount = util_amount(p.original_amount, 'original_amount', { nullable: true });
  if (util_has(p, 'expiry')) f.expiry = util_date(p.expiry, 'expiry');
  if (util_has(p, 'link')) f.link = util_url(p.link, 'link');
  if (util_has(p, 'notes')) f.notes = util_str(p.notes, 'notes', { max: 2000 });
  if (util_has(p, 'barcode_format')) f.barcode_format = vouchers_barcodeFormat_(p.barcode_format);
  return f;
}

function action_addVoucher(member, p) {
  if (!util_has(p, 'group_id') || !p.group_id) p.group_id = member.groupIds[0] || '';
  if (!p.group_id) throw new ApiError('forbidden', 'You are not a member of any group');
  if (!util_has(p, 'type_id')) p.type_id = '';
  if (!util_has(p, 'code')) p.code = '';
  var f = vouchers_fields_(member, p);
  var balance = util_amount(p.balance, 'balance', { nullable: true });
  if (!p.allowDuplicate) vouchers_assertNoDuplicate_(f.group_id, f.type_id, f.code, null);
  var now = util_nowIso();
  var v = {
    id: util_newId('v'),
    group_id: f.group_id,
    type_id: f.type_id,
    code: f.code,
    pin: f.pin || '',
    balance: balance,
    original_amount: f.original_amount === undefined || f.original_amount === null ? balance : f.original_amount,
    expiry: f.expiry || '',
    link: f.link || '',
    notes: f.notes || '',
    status: 'active',
    source: p.source === 'scan' ? 'scan' : 'manual',
    created_by: member.id,
    created_at: now,
    updated_by: member.id,
    updated_at: now,
    last_checked_at: '',
    barcode_format: f.barcode_format || '',
  };
  db_insert('Vouchers', v);
  var h = vouchers_log_(member, v.id, 'create', balance, balance, util_todayIso(), '');
  return { voucher: db_clean(v), history: [h] };
}

function action_updateVoucher(member, p) {
  var v = vouchers_find_(member, util_str(p.id, 'id', { required: true, max: 40 }));
  var f = vouchers_fields_(member, p.patch || {});
  var changed = Object.keys(f).filter(function (k) {
    // A column added later (barcode_format) reads as missing until Setup / repair is run.
    return VOUCHER_EDITABLE.indexOf(k) >= 0 && f[k] !== (v[k] === undefined ? '' : v[k]);
  });
  if (!changed.length) return { voucher: db_clean(v), history: [] };
  // How the code is shown at the register is a display choice, not an edit: no history entry.
  if (changed.length === 1 && changed[0] === 'barcode_format') {
    return { voucher: db_clean(db_update('Vouchers', v, { barcode_format: f.barcode_format })), history: [] };
  }
  var keyChanged = changed.some(function (k) {
    return k === 'code' || k === 'group_id' || k === 'type_id';
  });
  if (keyChanged && !(p.patch && p.patch.allowDuplicate)) {
    vouchers_assertNoDuplicate_(f.group_id || v.group_id, f.type_id || v.type_id, f.code || v.code, v.id);
  }
  var patch = { updated_by: member.id, updated_at: util_nowIso() };
  changed.forEach(function (k) {
    patch[k] = f[k];
  });
  var updated = db_update('Vouchers', v, patch);
  var h = vouchers_log_(member, v.id, 'edit', null, updated.balance, util_todayIso(), changed.join(', '));
  return { voucher: db_clean(updated), history: [h] };
}

/** "I used X": the new balance is computed here, under the script lock, so parallel uses all count. */
function action_useVoucher(member, p) {
  var v = vouchers_find_(member, util_str(p.id, 'id', { required: true, max: 40 }));
  var amount = util_amount(p.amount, 'amount', {});
  if (amount <= 0) throw new ApiError('invalid', 'amount: must be positive', { field: 'amount', reason: 'not_positive' });
  if (v.balance === null) {
    throw new ApiError('unknown_balance', 'The balance of this voucher is unknown; set the balance left instead');
  }
  if (amount > v.balance + 0.000001) {
    throw new ApiError('exceeds_balance', 'Amount is more than the balance', { balance: v.balance });
  }
  var newBalance = util_round2(v.balance - amount);
  var date = util_date(p.date, 'date') || util_todayIso();
  var note = util_str(p.note, 'note', { max: 500 });
  var updated = db_update('Vouchers', v, { balance: newBalance, updated_by: member.id, updated_at: util_nowIso() });
  var h = vouchers_log_(member, v.id, 'use', -amount, newBalance, date, note);
  return { voucher: db_clean(updated), history: [h] };
}

/** "Balance left is Y": overrides the stored balance (e.g. after forgetting to log purchases). */
function action_setBalance(member, p) {
  var v = vouchers_find_(member, util_str(p.id, 'id', { required: true, max: 40 }));
  var balance = util_amount(p.balance, 'balance', {});
  var date = util_date(p.date, 'date') || util_todayIso();
  var note = util_str(p.note, 'note', { max: 500 });
  var delta = v.balance === null ? null : util_round2(balance - v.balance);
  var updated = db_update('Vouchers', v, { balance: balance, updated_by: member.id, updated_at: util_nowIso() });
  var h = vouchers_log_(member, v.id, 'set_balance', delta, balance, date, note);
  return { voucher: db_clean(updated), history: [h] };
}

function action_archiveVoucher(member, p) {
  var v = vouchers_find_(member, util_str(p.id, 'id', { required: true, max: 40 }));
  var archived = p.archived !== false;
  var status = archived ? 'archived' : 'active';
  if (v.status === status) return { voucher: db_clean(v), history: [] };
  var updated = db_update('Vouchers', v, { status: status, updated_by: member.id, updated_at: util_nowIso() });
  var h = vouchers_log_(member, v.id, archived ? 'archive' : 'restore', null, v.balance, util_todayIso(), '');
  return { voucher: db_clean(updated), history: [h] };
}

/** Soft delete: the row stays in the sheet with status "deleted" and can be restored by hand. */
function action_deleteVoucher(member, p) {
  var v = vouchers_find_(member, util_str(p.id, 'id', { required: true, max: 40 }));
  var updated = db_update('Vouchers', v, { status: 'deleted', updated_by: member.id, updated_at: util_nowIso() });
  vouchers_log_(member, v.id, 'delete', null, v.balance, util_todayIso(), '');
  return { voucher: db_clean(updated), history: [] };
}
