/**
 * Groups and members. Admins manage them in the app (Settings ▸ People, the action_* functions
 * below); the sheet owner can also use the Shovarim menu (see menu.js).
 */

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

/* ---------- in-app management by admins (Settings ▸ People) ---------- */

/** True when `m` shares at least one group with `admin`. */
function members_visibleTo_(admin, m) {
  return auth_groupIds_(m).some(function (g) {
    return auth_inGroup(admin, g);
  });
}

/** A member the admin may manage. Members outside the admin's groups are "not found", like other groups' vouchers. */
function members_find_(admin, id) {
  var all = db_readAll('Members');
  for (var i = 0; i < all.length; i++) {
    if (all[i].id === id) {
      if (!members_visibleTo_(admin, all[i])) break;
      return all[i];
    }
  }
  throw new ApiError('not_found', 'Member not found');
}

/** What the app gets: no token hash, groups as a list of ids. */
function members_public_(m) {
  var out = db_clean(m);
  out.groups = auth_groupIds_(m);
  return out;
}

function members_adminGroups_(admin) {
  return db_readAll('Groups').filter(function (g) {
    return auth_inGroup(admin, g.id);
  });
}

function members_groupList_(v, field) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 50) throw util_invalid_(field, 'not_list');
  return v.map(function (g) {
    return util_str(g, field, { required: true, max: 40 });
  });
}

/** Everyone who shares a group with the admin, revoked members included, and the groups the admin can assign. */
function action_listMembers(admin) {
  auth_requireAdmin(admin);
  return {
    members: db_readAll('Members')
      .filter(function (m) {
        return members_visibleTo_(admin, m);
      })
      .map(members_public_),
    groups: members_adminGroups_(admin).map(db_clean),
  };
}

/**
 * Creates a member in one of the admin's groups, or in a new group that the admin joins too.
 * Returns the personal token once; the app turns it into the invite link.
 */
function action_inviteMember(admin, p) {
  auth_requireAdmin(admin);
  var name = util_str(p.name, 'name', { required: true, max: 80 });
  var groupId = util_str(p.group_id, 'group_id', { max: 40 });
  var newGroupName = util_str(p.new_group_name, 'new_group_name', { max: 80 });
  if (!groupId === !newGroupName) {
    throw new ApiError('invalid', 'group_id: choose a group or a new group name', { field: 'group_id', reason: 'required' });
  }
  var group = null;
  members_adminGroups_(admin).forEach(function (g) {
    var match = groupId ? g.id === groupId : String(g.name).trim().toLowerCase() === newGroupName.toLowerCase();
    if (match && !group) group = g;
  });
  if (!group && groupId) throw new ApiError('forbidden', 'You are not a member of this group');
  if (!group) {
    // A new household. Groups of other families with the same name are never reused.
    group = groups_create(newGroupName);
    members_addToGroup(admin, group.id);
    admin.groupIds.push(group.id);
  }
  var created = members_create(name, util_bool(p.admin) ? 'admin' : 'member', [group.id]);
  return { member: members_public_(created.member), token: created.token, group: db_clean(group) };
}

/** Replaces the member's token (the old link stops working) and re-enables a revoked member. */
function action_newMemberLink(admin, p) {
  auth_requireAdmin(admin);
  var m = members_find_(admin, util_str(p.id, 'id', { required: true, max: 40 }));
  // A new link opens every group of that member, so the admin must be in all of them
  // (otherwise an admin could read another family's vouchers). The sheet owner can still use the menu.
  var foreign = auth_groupIds_(m).some(function (g) {
    return !auth_inGroup(admin, g);
  });
  if (foreign && m.id !== admin.id) {
    throw new ApiError('forbidden', 'This member is also in groups you are not in', { reason: 'foreign_groups' });
  }
  var token = members_newToken_();
  var updated = db_update('Members', m, { token_hash: auth_hashToken(token), active: true });
  return { member: members_public_(updated), token: token };
}

function action_revokeMember(admin, p) {
  auth_requireAdmin(admin);
  var id = util_str(p.id, 'id', { required: true, max: 40 });
  if (id === admin.id) throw new ApiError('forbidden', 'You cannot revoke your own link', { reason: 'self' });
  return { member: members_public_(members_revoke(members_find_(admin, id))) };
}

/**
 * Adds or removes groups of the admin. Groups the admin is not in are kept as they are.
 * A member must stay in at least one group.
 */
function action_setMemberGroups(admin, p) {
  auth_requireAdmin(admin);
  var m = members_find_(admin, util_str(p.id, 'id', { required: true, max: 40 }));
  var add = members_groupList_(p.add, 'add');
  var remove = members_groupList_(p.remove, 'remove');
  add.concat(remove).forEach(function (g) {
    auth_requireGroup(admin, g);
  });
  var ids = auth_groupIds_(m).filter(function (g) {
    return remove.indexOf(g) < 0;
  });
  add.forEach(function (g) {
    if (ids.indexOf(g) < 0) ids.push(g);
  });
  if (!ids.length) {
    throw new ApiError('invalid', 'groups: a member must stay in at least one group', { field: 'groups', reason: 'last_group' });
  }
  return { member: members_public_(db_update('Members', m, { groups: ids.join(',') })) };
}
