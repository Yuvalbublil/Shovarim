/**
 * Tiny header-based table layer over the spreadsheet tabs.
 * Rows are matched by column name (not position), so columns can be reordered
 * or added by hand in the sheet without breaking anything.
 */

function db_kindOf_(tab, col) {
  var cols = SCHEMA[tab] || [];
  for (var i = 0; i < cols.length; i++) if (cols[i][0] === col) return cols[i][1];
  return 'text';
}

function db_sheet_(tab) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab);
  if (!sh) throw new ApiError('server', 'Missing tab "' + tab + '". Run Shovarim ▸ Setup in the sheet.');
  return sh;
}

function db_header_(sh) {
  var lastCol = sh.getLastColumn();
  if (lastCol < 1) return [];
  return sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });
}

function db_fromCell_(kind, raw) {
  if (kind === 'number') {
    if (raw === '' || raw === null || raw === undefined) return null;
    var n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.').trim());
    return isFinite(n) ? n : null;
  }
  if (kind === 'bool') return util_bool(raw);
  if (kind === 'date') {
    var d = util_normalizeDate(raw);
    return d === null ? String(raw) : d;
  }
  if (util_isDate_(raw)) return raw.toISOString();
  return raw === null || raw === undefined ? '' : String(raw).trim();
}

function db_toCell_(kind, v) {
  if (kind === 'number') return v === null || v === undefined || v === '' ? '' : Number(v);
  if (kind === 'bool') return !!v;
  return v === null || v === undefined ? '' : String(v);
}

/** Plain text for text/date cells: keeps long codes exact and stops formula injection. */
function db_formatOf_(kind) {
  return kind === 'number' ? '#,##0.00' : '@';
}

/** Reads all non-empty rows of a tab as objects. Each object carries its sheet row in `_row`. */
function db_readAll(tab) {
  var sh = db_sheet_(tab);
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var header = values[0].map(function (h) {
    return String(h).trim();
  });
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var obj = { _row: r + 1 };
    var empty = true;
    for (var c = 0; c < header.length; c++) {
      if (!header[c]) continue;
      var raw = row[c];
      if (raw !== '' && raw !== null && raw !== undefined) empty = false;
      obj[header[c]] = db_fromCell_(db_kindOf_(tab, header[c]), raw);
    }
    if (!empty) out.push(obj);
  }
  return out;
}

function db_writeRow_(tab, sh, rowIndex, obj, header) {
  if (rowIndex > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);
  var values = [];
  var formats = [];
  header.forEach(function (col) {
    var kind = db_kindOf_(tab, col);
    values.push(db_toCell_(kind, obj[col]));
    formats.push(db_formatOf_(kind));
  });
  var range = sh.getRange(rowIndex, 1, 1, header.length);
  range.setNumberFormats([formats]);
  range.setValues([values]);
}

function db_insert(tab, obj) {
  var sh = db_sheet_(tab);
  var header = db_header_(sh);
  db_writeRow_(tab, sh, sh.getLastRow() + 1, obj, header);
  return obj;
}

/** `row` must come from db_readAll (it carries `_row`). Returns the merged object. */
function db_update(tab, row, patch) {
  var sh = db_sheet_(tab);
  var header = db_header_(sh);
  var merged = Object.assign({}, row, patch);
  db_writeRow_(tab, sh, row._row, merged, header);
  return merged;
}

/** Copy without internal fields (`_row`) and secrets. */
function db_clean(obj) {
  var out = {};
  Object.keys(obj).forEach(function (k) {
    if (k.charAt(0) === '_' || k === 'token_hash') return;
    out[k] = obj[k];
  });
  return out;
}
