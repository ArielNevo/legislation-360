// ⚠ SCAFFOLD — NOT VERIFIED in a real Apps Script project. Pilot runtime (see gas/README.md).
//
// Identity: Session.getActiveUser().getEmail(). SEC (F1): the web app runs as the DEPLOYING account
// (executeAs USER_DEPLOYING, access DOMAIN). Users get NO access to the database sheet: if they could edit it
// they could bypass every server-side check by editing cells directly. Inside one Workspace domain
// getActiveUser() still returns the signed-in user's e-mail. The client never sends who it is.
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
      var props = PropertiesService.getScriptProperties();
      // SEC (F12): demo data is seeded only into an explicit demo copy (ALLOW_SEED=1 AND a pinned APP_TODAY).
      if (values.length <= 1 && props.getProperty('ALLOW_SEED') === '1' && props.getProperty('APP_TODAY')) {
        return { data: L360.buildSeed(), audit: [] };
      }
      var out = { data: {}, audit: [] };
      values.forEach(function (r) {
        if (!r[0]) return;
        var json = r.slice(1).map(unchunk_).join('');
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
      // SEC (F5): plain-text cells, and every chunk carries a fixed prefix, so a chunk that happens to start
      // with = + - @ is never parsed as a formula or a number by Sheets.
      sh.getRange(1, 1, rows.length, width).setNumberFormat('@').setValues(rows);
    },
  };
}

var CHUNK_PREFIX = 'j:';
function chunks_(s, n) { var out = []; for (var i = 0; i < s.length; i += n) out.push(CHUNK_PREFIX + s.slice(i, i + n)); return out.length ? out : [CHUNK_PREFIX]; }
// A sheet written before the prefix existed is read once as-is (logged) and rewritten with the prefix on the next save.
function unchunk_(c) { c = String(c); if (c.indexOf(CHUNK_PREFIX) === 0) return c.slice(CHUNK_PREFIX.length); if (c !== '') Logger.log('legacy unprefixed db cell — will be rewritten on next save'); return c; }
