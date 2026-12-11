// ⚠ SCAFFOLD — NOT VERIFIED in a real Apps Script project. Pilot runtime (see gas/README.md).
//
// Identity: Session.getActiveUser().getEmail() — requires the web app to run "as the user accessing it"
// inside the ministry's Workspace domain. The client never sends who it is.
// Storage: a Google Sheet (DB_SPREADSHEET_ID), hidden "db" tab, one cell-chunked JSON row per table plus the
// audit log (see sheetStore_). All calls are serialised with LockService.

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Legislation 360')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Called from the client with google.script.run.api(op). */
function api(op) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: { type: 'error', message: 'המערכת עמוסה, נסו שוב בעוד רגע' } };
  try {
    var props = PropertiesService.getScriptProperties();
    var directory = JSON.parse(props.getProperty('USER_DIRECTORY') || '{}'); // e-mail → person id, set by the admin
    // Pilot runs on the real date in Israel; set APP_TODAY (e.g. to L360.DEMO_TODAY) only for a demo copy.
    var today = props.getProperty('APP_TODAY') || Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'yyyy-MM-dd');
    return L360.handle(sheetStore_(), op, Session.getActiveUser().getEmail(), directory, today);
  } finally {
    lock.releaseLock();
  }
}

/** Store port backed by a spreadsheet: one cell-chunked JSON row per table on a hidden "db" sheet. */
function sheetStore_() {
  var id = PropertiesService.getScriptProperties().getProperty('DB_SPREADSHEET_ID');
  var sh = SpreadsheetApp.openById(id).getSheetByName('db');
  var CHUNK = 45000; // a cell holds up to 50,000 characters
  return {
    load: function () {
      var values = sh.getDataRange().getValues();
      if (values.length <= 1 && PropertiesService.getScriptProperties().getProperty('ALLOW_SEED') === '1') {
        return { data: L360.buildSeed(), audit: [] };
      }
      var out = { data: {}, audit: [] };
      values.forEach(function (r) {
        if (!r[0]) return;
        var json = r.slice(1).join('');
        if (r[0] === '__audit') out.audit = JSON.parse(json || '[]');
        else out.data[r[0]] = JSON.parse(json || '[]');
      });
      return out;
    },
    save: function (data, audit) {
      var rows = Object.keys(data).map(function (k) { return [k].concat(chunks_(JSON.stringify(data[k]), CHUNK)); });
      rows.push(['__audit'].concat(chunks_(JSON.stringify(audit), CHUNK)));
      var width = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 1);
      rows = rows.map(function (r) { while (r.length < width) r.push(''); return r; });
      sh.clearContents();
      sh.getRange(1, 1, rows.length, width).setValues(rows);
    },
  };
}

function chunks_(s, n) { var out = []; for (var i = 0; i < s.length; i += n) out.push(s.slice(i, i + n)); return out.length ? out : ['']; }
