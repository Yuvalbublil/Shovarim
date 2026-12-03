/** Errors returned to the app as { ok: false, error: { code, message, details } }. */
function ApiError(code, message, details) {
  this.name = 'ApiError';
  this.code = code;
  this.message = message || code;
  this.details = details || null;
}
ApiError.prototype = Object.create(Error.prototype);
ApiError.prototype.constructor = ApiError;

function util_newId(prefix) {
  return prefix + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function util_nowIso() {
  return new Date().toISOString();
}

function util_todayIso() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function util_round2(n) {
  return Math.round(n * 100) / 100;
}

function util_isDate_(v) {
  return Object.prototype.toString.call(v) === '[object Date]';
}

function util_isoFromParts_(y, m, d) {
  var dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
}

/**
 * Normalizes a date to ISO yyyy-mm-dd.
 * Accepts ISO, Israeli d/m/yy or d/m/yyyy (also with . or -), or a Date.
 * Returns '' for empty input and null when it cannot be understood.
 */
function util_normalizeDate(value) {
  if (value === null || value === undefined || value === '') return '';
  if (util_isDate_(value)) {
    if (isNaN(value.getTime())) return null;
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  var s = String(value).trim();
  if (!s) return '';
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(T.*)?$/);
  if (m) return util_isoFromParts_(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/);
  if (m) {
    var y = +m[3];
    if (y < 100) y += 2000;
    return util_isoFromParts_(y, +m[2], +m[1]);
  }
  return null;
}

function util_bool(v) {
  return v === true || v === 1 || String(v).toUpperCase() === 'TRUE';
}

/* ---------- input validation (throws ApiError 'invalid') ---------- */

function util_invalid_(field, reason) {
  return new ApiError('invalid', field + ': ' + reason, { field: field, reason: reason });
}

function util_str(v, field, opts) {
  opts = opts || {};
  if (v === undefined || v === null) v = '';
  if (typeof v === 'number') v = String(v);
  if (typeof v !== 'string') throw util_invalid_(field, 'not_text');
  v = v.trim();
  if (opts.required && !v) throw util_invalid_(field, 'required');
  if (v.length > (opts.max || 500)) throw util_invalid_(field, 'too_long');
  return v;
}

function util_amount(v, field, opts) {
  opts = opts || {};
  if (v === undefined || v === null || v === '') {
    if (opts.nullable) return null;
    throw util_invalid_(field, 'required');
  }
  var n = typeof v === 'number' ? v : Number(String(v).replace(',', '.').trim());
  if (typeof n !== 'number' || !isFinite(n)) throw util_invalid_(field, 'not_number');
  if (n < 0) throw util_invalid_(field, 'negative');
  if (n > 10000000) throw util_invalid_(field, 'too_large');
  return util_round2(n);
}

function util_url(v, field) {
  var s = util_str(v, field, { max: 2000 });
  if (s && !/^https?:\/\/[^\s]+$/i.test(s)) throw util_invalid_(field, 'not_url');
  return s;
}

function util_date(v, field) {
  if (v === undefined || v === null || v === '') return '';
  var d = util_normalizeDate(v);
  if (d === null) throw util_invalid_(field, 'not_date');
  return d;
}

function util_color(v) {
  var s = util_str(v, 'color', { max: 20 });
  if (s && !/^#[0-9a-fA-F]{6}$/.test(s)) throw util_invalid_('color', 'not_color');
  return s;
}

function util_has(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}
