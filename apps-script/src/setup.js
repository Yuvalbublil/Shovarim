/**
 * Creates any missing tabs/columns and applies column formats. Safe to run repeatedly:
 * existing data and hand-added columns are kept.
 */
function setup_ensureTabs() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SCHEMA).forEach(function (tab) {
    var sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
    var header = db_header_(sh);
    while (header.length && !header[header.length - 1]) header.pop();
    var missing = SCHEMA[tab]
      .map(function (c) {
        return c[0];
      })
      .filter(function (c) {
        return header.indexOf(c) < 0;
      });
    if (missing.length) {
      sh.getRange(1, header.length + 1, 1, missing.length).setValues([missing]);
      header = header.concat(missing);
    }
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, header.length).setFontWeight('bold');
    var dataRows = sh.getMaxRows() - 1;
    if (dataRows > 0) {
      header.forEach(function (col, i) {
        if (!col) return;
        sh.getRange(2, i + 1, dataRows, 1).setNumberFormat(db_formatOf_(db_kindOf_(tab, col)));
      });
    }
  });
}
