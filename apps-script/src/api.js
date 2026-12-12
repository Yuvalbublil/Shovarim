/**
 * Web app entry points.
 * The app POSTs JSON as text/plain (avoids a CORS preflight):
 *   { token, action, payload }  ->  { ok: true, data } | { ok: false, error: { code, message, details } }
 */

/** Built lazily: Apps Script runs files one by one, so top-level code must not reference other files. */
function api_actions_() {
  return {
    bootstrap: { fn: action_bootstrap, write: false },
    addVoucher: { fn: action_addVoucher, write: true },
    updateVoucher: { fn: action_updateVoucher, write: true },
    useVoucher: { fn: action_useVoucher, write: true },
    setBalance: { fn: action_setBalance, write: true },
    archiveVoucher: { fn: action_archiveVoucher, write: true },
    deleteVoucher: { fn: action_deleteVoucher, write: true },
    addType: { fn: action_addType, write: true },
    updateType: { fn: action_updateType, write: true },
    deleteType: { fn: action_deleteType, write: true },
    listMembers: { fn: action_listMembers, write: false },
    inviteMember: { fn: action_inviteMember, write: true },
    newMemberLink: { fn: action_newMemberLink, write: true },
    revokeMember: { fn: action_revokeMember, write: true },
    setMemberGroups: { fn: action_setMemberGroups, write: true },
    // Reads Gmail first, then takes the lock itself for the writing part (gmail.js).
    gmailScan: { fn: action_gmailScan, write: false },
    gmailImports: { fn: action_gmailImports, write: false },
    gmailResolve: { fn: action_gmailResolve, write: true },
    addGoal: { fn: action_addGoal, write: true },
    updateGoal: { fn: action_updateGoal, write: true },
    deleteGoal: { fn: action_deleteGoal, write: true },
    addDefaultGoals: { fn: action_addDefaultGoals, write: true },
    setMonthlyEmail: { fn: action_setMonthlyEmail, write: true },
  };
}

function doPost(e) {
  var body = e && e.postData ? e.postData.contents : '';
  return api_json_(api_handle(body));
}

/** Health check: open the web app URL in a browser to see that it is deployed. */
function doGet() {
  return api_json_({ ok: true, data: { app: 'shovarim', apiVersion: API_VERSION, scriptBuild: api_scriptBuild_() } });
}

/** The build id that npm run gas:bundle appends to Code.gs ('' when the script was not built that way). */
function api_scriptBuild_() {
  return typeof SCRIPT_BUILD === 'undefined' ? '' : SCRIPT_BUILD;
}

function api_json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function api_handle(body) {
  try {
    var req;
    try {
      req = JSON.parse(body || '{}');
    } catch (err) {
      throw new ApiError('invalid', 'Request is not valid JSON');
    }
    var actions = api_actions_();
    var def = Object.prototype.hasOwnProperty.call(actions, req.action) ? actions[req.action] : null;
    if (!def) throw new ApiError('invalid', 'Unknown action');
    var payload = req.payload && typeof req.payload === 'object' ? req.payload : {};
    var run = function () {
      var member = auth_member(req.token);
      return def.fn(member, payload);
    };
    return { ok: true, data: def.write ? api_withLock_(run) : run() };
  } catch (err) {
    if (err instanceof ApiError) {
      return { ok: false, error: { code: err.code, message: err.message, details: err.details } };
    }
    console.error(err && err.stack ? err.stack : err);
    return { ok: false, error: { code: 'server', message: String((err && err.message) || err) } };
  }
}

function api_withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new ApiError('busy', 'The server is busy, try again');
  try {
    var result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/** This month's purchases for the app; null when they cannot be worked out (the app then shows nothing). */
function api_monthly_() {
  try {
    return monthly_status_();
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return null;
  }
}

/** Everything the app needs, limited to the caller's groups. */
function action_bootstrap(member) {
  var mine = function (groupsCsv) {
    return auth_groupIds_({ groups: groupsCsv }).some(function (g) {
      return auth_inGroup(member, g);
    });
  };
  var vouchers = db_readAll('Vouchers').filter(function (v) {
    return v.status !== 'deleted' && auth_inGroup(member, v.group_id);
  });
  var ids = {};
  vouchers.forEach(function (v) {
    ids[v.id] = true;
  });
  return {
    me: { id: member.id, name: member.name, role: member.role, groups: member.groupIds },
    groups: db_readAll('Groups')
      .filter(function (g) {
        return auth_inGroup(member, g.id);
      })
      .map(db_clean),
    members: db_readAll('Members')
      .filter(function (m) {
        return mine(m.groups);
      })
      .map(function (m) {
        return { id: m.id, name: m.name };
      }),
    types: db_readAll('Types').map(db_clean),
    vouchers: vouchers.map(db_clean),
    history: db_readAll('History')
      .filter(function (h) {
        return ids[h.voucher_id];
      })
      .map(db_clean),
    goals: monthly_goals_().map(db_clean),
    monthly: api_monthly_(),
    serverTime: util_nowIso(),
    apiVersion: API_VERSION,
    scriptBuild: api_scriptBuild_(),
  };
}
