/** Invite-token authentication and permission checks. */

function auth_hashToken(token) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8);
  return bytes
    .map(function (b) {
      var h = ((b + 256) % 256).toString(16);
      return h.length === 1 ? '0' + h : h;
    })
    .join('');
}

function auth_groupIds_(member) {
  return String(member.groups || '')
    .split(',')
    .map(function (s) {
      return s.trim();
    })
    .filter(Boolean);
}

/** Resolves the calling member from their invite token, or throws 'unauthorized'. */
function auth_member(token) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 200) {
    throw new ApiError('unauthorized', 'Missing or invalid invite token');
  }
  var hash = auth_hashToken(token);
  var members = db_readAll('Members');
  for (var i = 0; i < members.length; i++) {
    var m = members[i];
    if (m.token_hash === hash && m.active) {
      m.groupIds = auth_groupIds_(m);
      return m;
    }
  }
  throw new ApiError('unauthorized', 'This invite link is not valid (it may have been revoked)');
}

function auth_inGroup(member, groupId) {
  return member.groupIds.indexOf(groupId) >= 0;
}

function auth_requireGroup(member, groupId) {
  if (!auth_inGroup(member, groupId)) throw new ApiError('forbidden', 'You are not a member of this group');
}

function auth_requireAdmin(member) {
  if (member.role !== 'admin') throw new ApiError('forbidden', 'Only an admin can do this');
}
