/** Groups and members. Managed by the sheet owner from the Shovarim menu (see menu.js). */

function groups_create(name) {
  var g = { id: util_newId('g'), name: String(name).trim(), created_at: util_nowIso() };
  db_insert('Groups', g);
  return g;
}

function groups_findByName(name) {
  var wanted = String(name).trim().toLowerCase();
  var all = db_readAll('Groups');
  for (var i = 0; i < all.length; i++) {
    if (String(all[i].name).trim().toLowerCase() === wanted || all[i].id === String(name).trim()) return all[i];
  }
  return null;
}

/** ~244 random bits, hex. Only its SHA-256 hash is stored. */
function members_newToken_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

/** Creates a member and returns { member, token }. The token is shown once in the invite link. */
function members_create(name, role, groupIds) {
  var token = members_newToken_();
  var m = {
    id: util_newId('m'),
    name: String(name).trim(),
    role: role === 'admin' ? 'admin' : 'member',
    groups: groupIds.join(','),
    token_hash: auth_hashToken(token),
    active: true,
    created_at: util_nowIso(),
  };
  db_insert('Members', m);
  return { member: m, token: token };
}

function members_findActiveByName(name) {
  var wanted = String(name).trim().toLowerCase();
  return db_readAll('Members').filter(function (m) {
    return m.active && (String(m.name).trim().toLowerCase() === wanted || m.id === String(name).trim());
  });
}

function members_revoke(member) {
  return db_update('Members', member, { active: false });
}

function members_addToGroup(member, groupId) {
  var ids = auth_groupIds_(member);
  if (ids.indexOf(groupId) < 0) ids.push(groupId);
  return db_update('Members', member, { groups: ids.join(',') });
}

/** Builds the personal join link: <app>/#/join?api=<web app url>&t=<token> */
function members_inviteLink(token) {
  var props = PropertiesService.getScriptProperties();
  var app = props.getProperty('APP_URL');
  var api = props.getProperty('API_URL');
  if (!app || !api) throw new Error('Run Shovarim ▸ Setup first (app URL and web app URL are missing).');
  var base = app.replace(/#.*$/, '');
  if (base.charAt(base.length - 1) !== '/') base += '/';
  return base + '#/join?api=' + encodeURIComponent(api) + '&t=' + encodeURIComponent(token);
}
