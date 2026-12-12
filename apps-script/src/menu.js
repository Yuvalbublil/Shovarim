/** "Shovarim" menu in the spreadsheet, for the owner/admin. */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Shovarim')
    .addItem('Setup / repair', 'menu_setup')
    .addSeparator()
    .addItem('Invite member…', 'menu_invite')
    .addItem('Add member to group…', 'menu_addToGroup')
    .addItem('Revoke member…', 'menu_revoke')
    .addSeparator()
    .addItem('Connect Gmail (Hever import)', 'menu_gmail')
    .addItem('Monthly reminder email…', 'menu_monthly')
    .addToUi();
}

function menu_prompt_(title, help, current) {
  var ui = SpreadsheetApp.getUi();
  var text = help + (current ? '\n\nLeave empty to keep:\n' + current : '');
  var res = ui.prompt(title, text, ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return null;
  return res.getResponseText().trim() || current || '';
}

function menu_setup() {
  var ui = SpreadsheetApp.getUi();
  setup_ensureTabs();
  var props = PropertiesService.getScriptProperties();

  var app = menu_prompt_('App URL', 'Where the app is hosted.', props.getProperty('APP_URL') || DEFAULT_APP_URL);
  if (app === null) return;
  if (!/^https?:\/\//.test(app)) return ui.alert('The app URL must start with https://');

  var api = menu_prompt_(
    'Web app URL',
    'Paste the Web app URL from Deploy ▸ Manage deployments (it ends with /exec).',
    props.getProperty('API_URL') || ''
  );
  if (api === null) return;
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(api)) {
    return ui.alert('That does not look like a web app URL (https://script.google.com/…/exec). Deploy first, then run Setup again.');
  }
  props.setProperties({ APP_URL: app, API_URL: api });

  if (db_readAll('Groups').length === 0) groups_create('בית');
  monthly_seedOnce_();
  ui.alert('Shovarim is ready ✔\n\nNext: Shovarim ▸ Invite member… (invite yourself first, you will be the admin).');
}

function menu_invite() {
  var ui = SpreadsheetApp.getUi();
  var name = menu_prompt_('Invite member', 'Name of the person (e.g. Noa):', '');
  if (!name) return;

  var groups = db_readAll('Groups');
  var groupName = menu_prompt_(
    'Group',
    'Which group (household) will ' +
      name +
      ' share vouchers with?\nExisting: ' +
      (groups.length
        ? groups
            .map(function (g) {
              return g.name;
            })
            .join(', ')
        : '(none)') +
      '\nA new name creates a new group.',
    groups.length ? groups[0].name : 'בית'
  );
  if (!groupName) return;
  var group = groups_findByName(groupName) || groups_create(groupName);

  var hasAdmin = db_readAll('Members').some(function (m) {
    return m.active && m.role === 'admin';
  });
  var role = 'admin';
  if (hasAdmin) {
    var answer = ui.alert('Admin?', 'Make ' + name + ' an admin (can edit and delete voucher types)?', ui.ButtonSet.YES_NO);
    role = answer === ui.Button.YES ? 'admin' : 'member';
  }

  var created = members_create(name, role, [group.id]);
  menu_showLink_(name, members_inviteLink(created.token));
}

function menu_addToGroup() {
  var ui = SpreadsheetApp.getUi();
  var name = menu_prompt_('Add member to group', 'Member name:', '');
  if (!name) return;
  var found = members_findActiveByName(name);
  if (found.length !== 1) return ui.alert(found.length ? 'More than one member has that name; use the member id.' : 'No active member named ' + name);
  var groupName = menu_prompt_('Group', 'Group name (a new name creates a new group):', '');
  if (!groupName) return;
  var group = groups_findByName(groupName) || groups_create(groupName);
  members_addToGroup(found[0], group.id);
  ui.alert(name + ' can now see the vouchers of "' + group.name + '".');
}

function menu_revoke() {
  var ui = SpreadsheetApp.getUi();
  var name = menu_prompt_('Revoke member', 'Name (or id) of the member whose link should stop working:', '');
  if (!name) return;
  var found = members_findActiveByName(name);
  if (!found.length) return ui.alert('No active member named ' + name);
  var answer = ui.alert('Revoke', 'Disable ' + found.length + ' link(s) for ' + name + '?', ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;
  found.forEach(members_revoke);
  ui.alert('Done. To give them access again, use Invite member… to create a new link.');
}

function menu_escape_(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function menu_showLink_(name, link) {
  var html =
    '<div style="font:14px sans-serif">' +
    '<p>Send this personal link to <b>' +
    menu_escape_(name) +
    '</b> privately (e.g. WhatsApp). Whoever has it can see and edit the group\'s vouchers. ' +
    'It is shown only once; you can always revoke it and invite again.</p>' +
    '<textarea id="l" readonly style="width:100%;height:96px;font:12px monospace">' +
    menu_escape_(link) +
    '</textarea>' +
    '<p><button onclick="var l=document.getElementById(\'l\');l.select();document.execCommand(\'copy\');this.textContent=\'Copied ✔\'">Copy link</button></p>' +
    '</div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(480).setHeight(280), 'Invite link');
}
