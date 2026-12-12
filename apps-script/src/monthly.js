/**
 * Monthly purchases: what the family buys every calendar month (e.g. 2 Good Pharm and 1 Rami Levy
 * or Carrefour voucher on Hever), and a reminder when the month is about to end without them.
 *
 * Goals live in the MonthlyGoals tab: anyone adds one, admins edit or delete. A goal counts the
 * purchases of any of its types made this month (Asia/Jerusalem):
 *   - Hever emails whose purchase date is this month (one email = its quantity), found by the daily
 *     trigger in Gmail and by the app's own scans (EmailImports);
 *   - vouchers added by hand in the app this month (emailed vouchers are counted from their email).
 * Everything is computed per month, so the counts start again from zero on the 1st.
 *
 * In the last MONTHLY_WINDOW_DAYS days of the month, while a goal is short, the app shows a banner,
 * and the daily trigger (turned on by an admin) sends the sheet owner one email: one per month.
 */

/** The reminder starts this many days before the month ends (the last day included). */
var MONTHLY_WINDOW_DAYS = 7;
/** The first goals: the family's usual monthly Hever purchases (HEVER_HINTS keys). */
var MONTHLY_DEFAULT_GOALS = [
  { hints: ['good_pharm'], count: 2 },
  { hints: ['rami_levy', 'carrefour'], count: 1 },
];
var MONTHLY_TRIGGER_FN = 'monthly_daily';
/** Script properties. */
var MONTHLY_PROP_GMAIL = 'MONTHLY_GMAIL'; // { month, checked_at, messages: { <id>: { title, quantity, purchased_at } | { other: 1 } } }
var MONTHLY_PROP_SENT = 'MONTHLY_EMAIL_SENT'; // 'yyyy-MM' of the last reminder email
var MONTHLY_PROP_ON = 'MONTHLY_EMAIL_ON'; // '1' while the daily trigger is installed
var MONTHLY_PROP_SEEDED = 'MONTHLY_GOALS_SEEDED'; // '1' once the default goals were added

/* ---------- dates ---------- */

/** { month: 'yyyy-MM', daysLeft, inWindow } for an ISO day. */
function monthly_when_(today) {
  var y = Number(today.slice(0, 4));
  var m = Number(today.slice(5, 7));
  var d = Number(today.slice(8, 10));
  var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  var daysLeft = last - d;
  return { month: today.slice(0, 7), daysLeft: daysLeft, inWindow: daysLeft < MONTHLY_WINDOW_DAYS };
}

/** 'yyyy-MM' of an ISO date-time (UTC) in the script's time zone; '' when unreadable. */
function monthly_monthOf_(isoDateTime) {
  if (!isoDateTime) return '';
  var dt = new Date(isoDateTime);
  if (isNaN(dt.getTime())) return String(isoDateTime).slice(0, 7);
  return (util_normalizeDate(dt) || '').slice(0, 7);
}

/* ---------- goals ---------- */

function monthly_hasTab_() {
  return !!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('MonthlyGoals');
}

function monthly_requireTab_() {
  if (!monthly_hasTab_()) throw new ApiError('setup_needed', 'Run Shovarim ▸ Setup / repair in the sheet first');
}

function monthly_goals_() {
  if (!monthly_hasTab_()) return [];
  return db_readAll('MonthlyGoals').filter(function (g) {
    return !g.deleted;
  });
}

function monthly_typeIds_(csv) {
  return String(csv || '')
    .split(',')
    .map(function (s) {
      return s.trim();
    })
    .filter(Boolean);
}

function monthly_find_(id) {
  var all = db_readAll('MonthlyGoals');
  for (var i = 0; i < all.length; i++) {
    if (all[i].id === id && !all[i].deleted) return all[i];
  }
  throw new ApiError('not_found', 'Monthly goal not found');
}

/** Validates the editable fields present in `p`. */
function monthly_fields_(p) {
  var f = {};
  if (util_has(p, 'label')) f.label = util_str(p.label, 'label', { max: 80 });
  if (util_has(p, 'count')) {
    var n = Number(p.count);
    if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 99) throw util_invalid_('count', 'not_number');
    f.count = n;
  }
  if (util_has(p, 'type_ids')) {
    var ids = Array.isArray(p.type_ids) ? p.type_ids : monthly_typeIds_(p.type_ids);
    var live = {};
    db_readAll('Types').forEach(function (t) {
      if (!t.deleted) live[t.id] = true;
    });
    var seen = {};
    ids = ids
      .map(function (id) {
        return util_str(id, 'type_ids', { max: 40 });
      })
      .filter(function (id) {
        if (!id || seen[id]) return false;
        seen[id] = true;
        return true;
      });
    if (!ids.length) throw util_invalid_('type_ids', 'required');
    ids.forEach(function (id) {
      if (!live[id]) throw new ApiError('not_found', 'Voucher type not found');
    });
    f.type_ids = ids.join(',');
  }
  return f;
}

function monthly_insert_(memberId, f) {
  var now = util_nowIso();
  var g = {
    id: util_newId('g'),
    label: f.label || '',
    type_ids: f.type_ids,
    count: f.count,
    created_by: memberId,
    created_at: now,
    updated_at: now,
    deleted: false,
  };
  db_insert('MonthlyGoals', g);
  return g;
}

/**
 * Adds the default goals, creating their types from the built-in Hever hints when missing (a type
 * deleted on purpose is not brought back). Returns the goals added.
 */
function monthly_addDefaults_(memberId) {
  var types = db_readAll('Types');
  var out = [];
  MONTHLY_DEFAULT_GOALS.forEach(function (d) {
    var ids = [];
    d.hints.forEach(function (key) {
      var hint = gmail_hintByKey_(key);
      if (!hint) return;
      var type = hever_hintType_(hint, types);
      if (!type && !gmail_hintDeleted_(hint, types)) type = gmail_typeFromHint_({ id: memberId }, hint, types);
      if (type && ids.indexOf(type.id) < 0) ids.push(type.id);
    });
    if (ids.length) out.push(monthly_insert_(memberId, { label: '', type_ids: ids.join(','), count: d.count }));
  });
  PropertiesService.getScriptProperties().setProperty(MONTHLY_PROP_SEEDED, '1');
  return out;
}

/** Setup / repair: the default goals, the first time only (deleting them all later is respected). */
function monthly_seedOnce_() {
  if (PropertiesService.getScriptProperties().getProperty(MONTHLY_PROP_SEEDED)) return [];
  if (db_readAll('MonthlyGoals').length) return [];
  return monthly_addDefaults_('setup');
}

/* ---------- counting ---------- */

function monthly_cache_(month) {
  var raw = PropertiesService.getScriptProperties().getProperty(MONTHLY_PROP_GMAIL);
  var c = null;
  try {
    c = raw ? JSON.parse(raw) : null;
  } catch (e) {
    c = null;
  }
  return c && c.month === month ? c : { month: month, checked_at: '', messages: {} };
}

/** Bought this month, per type id: { <type id>: count }. */
function monthly_purchases_(month, types) {
  var byMsg = {};
  var cache = monthly_cache_(month);
  Object.keys(cache.messages).forEach(function (id) {
    var m = cache.messages[id];
    if (m && !m.other) byMsg[id] = { title: m.title, quantity: m.quantity, type_id: '' };
  });
  if (SpreadsheetApp.getActiveSpreadsheet().getSheetByName('EmailImports')) {
    db_readAll('EmailImports').forEach(function (r) {
      if (String(r.purchased_at || '').slice(0, 7) !== month) return;
      var m = byMsg[r.message_id] || (byMsg[r.message_id] = { title: r.title, quantity: 0, type_id: '' });
      m.quantity = Math.max(Number(m.quantity) || 0, Number(r.quantity) || 1);
      // A type the admin picked for a suggestion wins over matching the name again.
      if (r.type_id) m.type_id = r.type_id;
    });
  }
  var counts = {};
  var add = function (typeId, n) {
    if (typeId) counts[typeId] = (counts[typeId] || 0) + n;
  };
  Object.keys(byMsg).forEach(function (id) {
    var m = byMsg[id];
    var typeId = m.type_id;
    if (!typeId) {
      var match = hever_matchType_(m.title || '', types);
      typeId = match.type ? match.type.id : '';
    }
    add(typeId, Math.max(1, Number(m.quantity) || 1));
  });
  db_readAll('Vouchers').forEach(function (v) {
    if (v.status === 'deleted' || v.source === 'email') return;
    if (monthly_monthOf_(v.created_at) === month) add(v.type_id, 1);
  });
  return counts;
}

/**
 * This month's progress, from the sheet and the Gmail cache (never reads Gmail):
 * { month, today, days_left, in_window, complete, email_on, email_sent, checked_at,
 *   progress: [{ goal_id, bought, count }] }.
 */
function monthly_status_(today) {
  today = today || util_todayIso();
  var when = monthly_when_(today);
  var props = PropertiesService.getScriptProperties();
  var goals = monthly_goals_();
  var counts = goals.length ? monthly_purchases_(when.month, db_readAll('Types')) : {};
  var progress = goals.map(function (g) {
    var bought = 0;
    monthly_typeIds_(g.type_ids).forEach(function (id) {
      bought += counts[id] || 0;
    });
    return { goal_id: g.id, bought: bought, count: Number(g.count) || 0 };
  });
  return {
    month: when.month,
    today: today,
    days_left: when.daysLeft,
    in_window: when.inWindow,
    complete: progress.every(function (p) {
      return p.bought >= p.count;
    }),
    email_on: props.getProperty(MONTHLY_PROP_ON) === '1',
    email_sent: props.getProperty(MONTHLY_PROP_SENT) === when.month,
    checked_at: monthly_cache_(when.month).checked_at,
    progress: progress,
  };
}

/**
 * Reads this month's Hever emails into the cache (each email once). Gmail search dates are not in
 * Israel time, so the search starts a day early and the purchase date decides.
 */
function monthly_refreshGmail_(today) {
  if (typeof Gmail === 'undefined') return;
  var month = today.slice(0, 7);
  var first = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 0));
  var after = first.getUTCFullYear() + '/' + (first.getUTCMonth() + 1) + '/' + first.getUTCDate();
  var cache = monthly_cache_(month);
  gmail_listIds_({ q: GMAIL_HEVER_QUERY + ' after:' + after }).forEach(function (id) {
    if (cache.messages[id]) return;
    var items = gmail_read_(id);
    var f = items[0];
    if (!f || String(f.purchased_at || '').slice(0, 7) !== month) {
      cache.messages[id] = { other: 1 };
      return;
    }
    cache.messages[id] = { title: String(f.title || '').slice(0, 200), quantity: Number(f.quantity) || 1, purchased_at: f.purchased_at };
  });
  cache.checked_at = util_nowIso();
  PropertiesService.getScriptProperties().setProperty(MONTHLY_PROP_GMAIL, JSON.stringify(cache));
}

/* ---------- reminder email ---------- */

function monthly_goalName_(g, types) {
  if (g.label) return g.label;
  var byId = {};
  types.forEach(function (t) {
    byId[t.id] = t;
  });
  return monthly_typeIds_(g.type_ids)
    .map(function (id) {
      var t = byId[id];
      return t ? t.name_he || t.name_en : '';
    })
    .filter(Boolean)
    .join(' / ');
}

/** { subject, body, htmlBody } of the reminder, in Hebrew. */
function monthly_email_(st) {
  var types = db_readAll('Types');
  var goals = {};
  monthly_goals_().forEach(function (g) {
    goals[g.id] = g;
  });
  var lines = st.progress
    .filter(function (p) {
      return p.bought < p.count && goals[p.goal_id];
    })
    .map(function (p) {
      return monthly_goalName_(goals[p.goal_id], types) + ': נקנו ' + p.bought + ' מתוך ' + p.count;
    });
  var left = st.days_left === 0 ? 'היום היום האחרון בחודש' : st.days_left === 1 ? 'נשאר יום אחד לסוף החודש' : 'נשארו ' + st.days_left + ' ימים לסוף החודש';
  var app = PropertiesService.getScriptProperties().getProperty('APP_URL') || DEFAULT_APP_URL;
  var subject = 'שוברים: עוד לא נקנו כל השוברים של החודש';
  var body = left + '. עוד חסר:\n' + lines.map(function (l) {
    return '• ' + l;
  }).join('\n') + '\n\n' + app;
  var htmlBody =
    '<div dir="rtl" style="font:15px sans-serif">' +
    '<p>' + menu_escape_(left) + '. עוד חסר:</p><ul>' +
    lines
      .map(function (l) {
        return '<li>' + menu_escape_(l) + '</li>';
      })
      .join('') +
    '</ul><p><a href="' + menu_escape_(app) + '">פתיחת שוברים</a></p>' +
    '<p style="color:#64748b;font-size:12px">תזכורת אחת בחודש. לביטול: הגדרות ▸ קניות חודשיות.</p></div>';
  return { subject: subject, body: body, htmlBody: htmlBody };
}

/**
 * The daily trigger: reads this month's Hever emails, then, in the reminder window and while a goal
 * is short, emails the sheet owner once this month. Returns the status.
 */
function monthly_daily() {
  var today = util_todayIso();
  try {
    monthly_refreshGmail_(today);
  } catch (e) {
    console.error('Monthly: Gmail not read: ' + (e && e.message ? e.message : e));
  }
  var st = monthly_status_(today);
  var props = PropertiesService.getScriptProperties();
  if (st.in_window && !st.complete && !st.email_sent && st.progress.length) {
    var mail = monthly_email_(st);
    MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: mail.subject, body: mail.body, htmlBody: mail.htmlBody, name: 'שוברים' });
    props.setProperty(MONTHLY_PROP_SENT, st.month);
    st.email_sent = true;
  }
  return st;
}

/** Installs (on) or removes (off) the daily trigger; never leaves two. */
function monthly_setTrigger_(on) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === MONTHLY_TRIGGER_FN) ScriptApp.deleteTrigger(t);
  });
  if (on) ScriptApp.newTrigger(MONTHLY_TRIGGER_FN).timeBased().everyDays(1).atHour(9).create();
  PropertiesService.getScriptProperties().setProperty(MONTHLY_PROP_ON, on ? '1' : '');
}

/* ---------- actions ---------- */

function action_addGoal(member, p) {
  monthly_requireTab_();
  var f = monthly_fields_(p);
  if (!f.type_ids) throw util_invalid_('type_ids', 'required');
  if (!f.count) throw util_invalid_('count', 'required');
  var g = monthly_insert_(member.id, f);
  return { goal: db_clean(g), monthly: monthly_status_() };
}

function action_updateGoal(member, p) {
  auth_requireAdmin(member);
  monthly_requireTab_();
  var g = monthly_find_(util_str(p.id, 'id', { required: true, max: 40 }));
  var f = monthly_fields_(p.patch || {});
  f.updated_at = util_nowIso();
  var out = db_update('MonthlyGoals', g, f);
  return { goal: db_clean(out), monthly: monthly_status_() };
}

function action_deleteGoal(member, p) {
  auth_requireAdmin(member);
  monthly_requireTab_();
  var g = monthly_find_(util_str(p.id, 'id', { required: true, max: 40 }));
  var out = db_update('MonthlyGoals', g, { deleted: true, updated_at: util_nowIso() });
  return { goal: db_clean(out), monthly: monthly_status_() };
}

/** The app's "add the usual goals" button, when there are none. */
function action_addDefaultGoals(member) {
  monthly_requireTab_();
  if (monthly_goals_().length) throw new ApiError('duplicate', 'There are monthly goals already');
  var created = monthly_addDefaults_(member.id);
  return { goals: created.map(db_clean), types: db_readAll('Types').map(db_clean), monthly: monthly_status_() };
}

/** Turns the once-a-month reminder email on or off (admins). */
function action_setMonthlyEmail(member, p) {
  auth_requireAdmin(member);
  monthly_setTrigger_(util_bool(p.on));
  return { monthly: monthly_status_() };
}

/* ---------- sheet menu ---------- */

function menu_monthly() {
  var ui = SpreadsheetApp.getUi();
  var on = PropertiesService.getScriptProperties().getProperty(MONTHLY_PROP_ON) === '1';
  var answer = ui.alert(
    'Monthly reminder',
    on
      ? 'The monthly reminder email is on. Turn it off?'
      : 'Email you once a month, ' + MONTHLY_WINDOW_DAYS + ' days before the month ends, if the monthly vouchers were not bought yet?',
    ui.ButtonSet.YES_NO
  );
  if (answer !== ui.Button.YES) return;
  monthly_setTrigger_(!on);
  ui.alert(on ? 'The reminder is off.' : 'The reminder is on. It checks every morning and emails at most once a month.');
}
