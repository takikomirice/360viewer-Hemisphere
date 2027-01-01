const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createMemberApp } = require('./helpers/member-app');
const { createSheet } = require('./helpers/sheet');

const actions = ['setupSheets', 'inspectMemberMigration_', 'migrateMembers_',
  'createStudentSheetFromMenu', 'updateStudentSheetDropdownsFromMenu', 'bulkImportStudentSheetFromMenu'];
const secret = 'private@example.test /private/EDIT_KEY=secret';
const hidden = /private|secret|EDIT_KEY|@/;

function menuApp(language = 'en', pack = true) {
  const app = createMemberApp();
  const { gas, state, parent } = app;
  state.menu = true;
  const users = [{ 'hemisphere.language': language }, {}];
  state.user = 0;
  gas.PropertiesService.getUserProperties = () => ({
    getProperty: key => users[state.user][key] ?? null,
    setProperty(key, value) { users[state.user][key] = value; }
  });
  state.validations = 0;
  if (pack) {
    vm.runInContext(fs.readFileSync(require.resolve('../Ja.js'), 'utf8'), gas);
    const validate = gas.validateI18nMessages_;
    gas.validateI18nMessages_ = (...args) => { state.validations++; return validate(...args); };
  }
  const menus = new Map(), alerts = [], toasts = [];
  const ui = {
    ButtonSet: { OK: 'OK', YES_NO: 'YES_NO' }, Button: { YES: 'YES' },
    alert(title, body, buttons) {
      assert.equal(state.locked, false);
      alerts.push([title, body, buttons]);
      return state.answer;
    },
    createMenu(name) {
      const items = [];
      return {
        addItem(label, callback) { items.push([label, callback]); return this; },
        addSeparator() { return this; },
        addToUi() { menus.set(name, items); }
      };
    }
  };
  gas.SpreadsheetApp.getUi = () => ui;
  gas.SpreadsheetApp.newDataValidation = () => ({
    requireValueInList() { return this; }, requireFormulaSatisfied() { return this; },
    requireCheckbox() { return this; }, setAllowInvalid() { return this; }, build() { return {}; }
  });
  parent.toast = (message, title) => {
    assert.equal(state.locked, false);
    toasts.push([message, title]);
  };
  const sheets = new Map();
  const getSheet = parent.getSheetByName;
  parent.getSheetByName = name => sheets.get(name) || getSheet(name);
  parent.insertSheet = name => {
    const sheet = createSheet(name);
    sheets.set(name, sheet);
    return sheet;
  };
  return { ...app, users, menus, alerts, toasts, sheets };
}

function legacyApp(language) {
  const app = menuApp(language);
  const { gas, state, sheets } = app;
  state.installed = false;
  gas.Drive.Files = { get: () => ({ ownedByMe: true, shared: false }) };
  state.metadata.length = 0;
  const props = { EDIT_KEY: secret };
  gas.PropertiesService.getScriptProperties = () => ({
    getProperty: key => props[key] ?? null,
    getProperties: () => ({ ...props }),
    setProperty(key, value) { props[key] = value; },
    deleteProperty(key) { delete props[key]; }
  });
  sheets.set('config', createSheet('config', [['Setting', 'Value', 'Description'], ['EDIT_KEY', secret]]));
  sheets.set('scenes', createSheet('scenes', [['id'], ['a'], ['b']]));
  return { ...app, props };
}

test('changing language rebuilds one Hemisphere menu per user without touching shared data', () => {
  const { gas, state, roster, users, menus, parent } = menuApp('unknown');
  const before = gas.PropertiesService.getScriptProperties().getProperties();
  let imports = 0, writes = 0;
  gas.importDataFromStudentSheet_ = () => { imports++; };
  parent.insertSheet = gas.SpreadsheetApp.flush = () => { writes++; };
  const items = () => menus.get('Hemisphere');
  gas.onOpen();
  assert.deepEqual([...menus.keys()], ['Hemisphere']);
  assert.equal(items()[0][0], 'Set up or update');
  assert.equal(state.validations, 1);
  gas[items().find(([label]) => label.includes('日本語'))[1]]();
  assert.equal(state.validations, 2);
  assert.equal(items()[0][0], '初期設定・更新');
  assert.deepEqual(items().slice(0, 6).map(item => item[1]), actions);
  for (const [label, callback] of items().slice(0, 6)) {
    assert.match(label, /[ぁ-龯]/);
    assert.equal(typeof gas[callback], 'function');
  }
  state.user = 1;
  gas.onOpen();
  assert.equal(items()[0][0], 'Set up or update');
  assert.deepEqual(users, [{ 'hemisphere.language': 'ja' }, {}]);
  state.user = 0;
  gas.onOpen();
  assert.equal(items()[0][0], '初期設定・更新');
  gas[items().find(([label]) => label.includes('English'))[1]]();
  assert.equal(items()[0][0], 'Set up or update');
  assert.deepEqual(users, [{ 'hemisphere.language': 'en' }, {}]);
  assert.deepEqual([...menus.keys()], ['Hemisphere']);
  assert.deepEqual(state.reads, []);
  assert.deepEqual(roster.writes, []);
  assert.equal(writes, 0);
  assert.equal(imports, 0);
  assert.deepEqual(gas.PropertiesService.getScriptProperties().getProperties(), before);
});

for (const kind of ['absent', 'invalid', 'unreadable preference']) {
  test(kind + ' falls back to all six English actions without rewriting preferences', () => {
    const { gas, menus, users } = menuApp('ja', kind !== 'absent');
    if (kind === 'invalid') gas.hemisphereLanguagePack_ = () => ({
      language: 'ja', label: '日本語', messages: [['server.setup', '{wrong}']]
    });
    if (kind === 'unreadable preference') gas.PropertiesService.getUserProperties = () => { throw Error(secret); };
    gas.onOpen();
    const items = menus.get('Hemisphere');
    assert.ok(items);
    assert.deepEqual(items.slice(0, 6).map(item => item[1]), actions);
    for (const [label] of items.slice(0, 6)) assert.doesNotMatch(label, /[ぁ-龯]/);
    if (kind !== 'unreadable preference') assert.equal(items.length, 6);
    assert.equal(users[0]['hemisphere.language'], 'ja');
  });
}

test('English setup errors point to the exact read-only inspection menu item', () => {
  const { gas, menus } = legacyApp('en');
  gas.onOpen();
  const [inspect] = menus.get('Hemisphere').find(([, action]) => action === 'inspectMemberMigration_');
  assert.equal(inspect, 'Inspect before migration (read only)');
  assert.throws(() => gas.setupSheets(), error =>
    error.message.startsWith('MIGRATION_REQUIRED:') && error.message.includes(inspect));
});

for (const language of ['en', 'ja']) {
  const ja = language === 'ja';
  test(language + ' setup reports repairs and member guidance without exposing config values', () => {
    const { gas, parent, alerts, state, sheets } = menuApp(language);
    parent.insertSheet('hotspotOwners').appendRow(['hotspotId', 'memberId', 'groupIdAtCreation']);
    sheets.set('config', createSheet('config', [['Setting', 'Value', 'Description'], ['NORTH_x', secret, '']]));
    gas.setupSheets();
    const output = alerts.flat().join(' ');
    assert.match(output, ja ? /初期設定/ : /set[ -]?up/i);
    assert.match(output, ja ? /メンバー/ : /member/i);
    if (!ja) assert.match(alerts.at(-1)[1], /More actions → Manage members/);
    assert.match(output, /IMAGE_DRIVE_URL/);
    assert.match(output, /NORTH_/);
    assert.doesNotMatch(output, hidden);
    if (!ja) assert.doesNotMatch(output, /[ぁ-龯]/);
    assert.equal(state.validations, ja ? 1 : 0);
  });

  test(language + ' setup blocks a legacy tour and migration checks counts, consent and completion', () => {
    const { gas, props, alerts, state } = legacyApp(language);
    assert.throws(() => gas.setupSheets(), ja ? /移行前の点検/ : /inspect/i);
    const summary = gas.inspectMemberMigration_();
    assert.equal(summary.scenes, 2);
    assert.match(alerts.at(-1)[1], /2/);
    assert.match(alerts.at(-1)[1], /config.*1.*Script Properties.*1/s);
    gas.migrateMembers_();
    const [, message, buttons] = alerts.at(-1);
    assert.equal(buttons, 'YES_NO');
    assert.match(message, ja ? /バックアップ/ : /backup/i);
    assert.match(message, ja ? /旧デプロイ/ : /old deployments/i);
    assert.match(message, ja ? /旧トークン/ : /old tokens/i);
    assert.equal(props.EDIT_KEY, secret);
    assert.equal(props.HEMISPHERE_INSTALLER, undefined);
    state.answer = 'YES';
    gas.migrateMembers_();
    assert.equal(props.EDIT_KEY, undefined);
    assert.equal(JSON.parse(props.HEMISPHERE_INSTALLER).mode, 'members');
    assert.match(alerts.at(-1)[0], ja ? /移行完了/ : /migration complete/i);
    if (!ja) assert.match(alerts.at(-1)[1], /More actions → Manage members/);
    assert.doesNotMatch(JSON.stringify(alerts), /secret|EDIT_KEY|@/);
    if (!ja) assert.doesNotMatch(JSON.stringify(alerts), /[ぁ-龯]/);
    assert.equal(state.validations, ja ? 4 : 0);
  });

  test(language + ' menu reports linked sheet, refreshed lists, imported and skipped rows', () => {
    const { gas, sheets, toasts, state } = menuApp(language);
    const student = createSheet('シート1', [
      ['No', 'Target scene', 'Label', 'Description', 'Link URL', 'Photo', 'Jump target', 'Status'],
      [1, 'Scene', secret], [2, 'Missing', secret], [3, 'Missing', secret]
    ]);
    sheets.set('config', createSheet('config', [['Setting', 'Value', 'Description'],
      ['IMAGE_DRIVE_URL', 'https://drive.google.com/drive/folders/images1234567890', '']]));
    gas.PropertiesService.getScriptProperties().setProperty('STUDENT_SHEET_ID', 'linked1234567890');
    gas.SpreadsheetApp.openById = () => ({ getSheetByName: () => student, getUrl: () => 'official' });
    gas.Session.getScriptTimeZone = () => 'Asia/Tokyo';
    gas.Utilities.formatDate = () => 'date';
    gas.getConfigFromFolder_ = () => ({ images: [{ name: 'Scene', id: 'scene' }] });
    assert.equal(gas.createStudentSheetFromMenu().alreadyExists, true);
    assert.match(toasts.at(-1)[0], ja ? /作成済み/ : /already/i);
    assert.equal(gas.updateStudentSheetDropdownsFromMenu().success, true);
    assert.match(toasts.at(-1)[0], ja ? /更新/ : /updated/i);
    assert.equal(gas.bulkImportStudentSheetFromMenu().count, 1);
    assert.match(toasts.at(-1)[0], ja ? /1件.*2件/ : /1 row\b.*2 rows/s);
    assert.equal(student.__rows[1][7], 'done');
    assert.doesNotMatch(JSON.stringify(toasts), hidden);
    if (!ja) assert.doesNotMatch(JSON.stringify(toasts), /[ぁ-龯]/);
    assert.equal(state.validations, ja ? 3 : 0);
  });

  test(language + ' bulk failures hide raw exceptions and do not repeat the import', () => {
    const { gas, toasts, state } = menuApp(language);
    let calls = 0;
    gas.PropertiesService.getScriptProperties().setProperty('STUDENT_SHEET_ID', 'linked1234567890');
    gas.SpreadsheetApp.openById = () => { calls++; throw Error(secret); };
    const result = gas.bulkImportStudentSheetFromMenu();
    assert.equal(result.success, false);
    assert.equal(result.count, 0);
    assert.equal(result.errorCode, 'IMPORT_FAILED');
    assert.doesNotMatch(JSON.stringify([toasts, result]), hidden);
    assert.match(toasts[0][0], ja ? /確認/ : /check/i);
    assert.equal(calls, 1);
    assert.equal(state.locked, false);
  });
}

test('preference write denial leaves the current menu usable and hides service details', () => {
  const { gas, menus, alerts } = menuApp();
  gas.onOpen();
  gas.PropertiesService.getUserProperties = () => ({
    getProperty() { return 'en'; }, setProperty() { throw Error(secret); }
  });
  assert.ok(menus.has('Hemisphere'));
  gas[menus.get('Hemisphere').find(([label]) => label.includes('日本語'))[1]]();
  assert.match(alerts.at(-1)[1], /language/i);
  assert.doesNotMatch(JSON.stringify(alerts), hidden);
  assert.equal(menus.get('Hemisphere')[0][0], 'Set up or update');
});

test('installer operation errors report safe guidance even when the failure contains private data', () => {
  const { gas, parent, state } = menuApp();
  parent.getSheetByName = () => { throw Error(secret); };
  for (const action of actions.slice(0, 3)) {
    assert.throws(() => gas[action](), error => {
      assert.doesNotMatch(error.message, hidden);
      assert.match(error.message, /check|inspect/i);
      return true;
    });
    assert.equal(state.locked, false);
  }
});

test('migration issues have language-independent identities and report the affected sheet', () => {
  const { gas, sheets, users, alerts } = legacyApp('ja');
  sheets.set('info', createSheet('info', [[secret]]));
  const before = gas.inspectMemberMigration_();
  assert.match(alerts.at(-1)[1], /info.*見出し/);
  users[0]['hemisphere.language'] = 'en';
  assert.deepEqual(gas.inspectMemberMigration_(), before);
  assert.match(alerts.at(-1)[1], /headers.*info|info.*headers/i);
  assert.throws(() => gas.migrateMembers_(), /info/);
  assert.doesNotMatch(JSON.stringify(alerts), hidden);
});

test('RPC failures have fixed codes, retain error and success fields and never echo exceptions', () => {
  const { gas } = menuApp();
  const payload = { __actor: gas.getEditAccess_().actorKey };
  gas.getEditableSceneContext_ = gas.getStudentSheetContext_ = () => { throw Error(secret); };
  gas.getAppConfig_ = () => ({ IMAGE_DRIVE_URL: 'https://drive.google.com/file/d/example123456789/view' });
  gas.DriveApp = { getFileById() { throw Error(secret); } };
  for (const [result, code] of [
    [gas.getConfig(), 'CONFIG_UNAVAILABLE'],
    [gas.getSceneSettings(payload), 'SCENE_UNAVAILABLE'],
    [gas.getImageDataUri('bad'), 'IMAGE_UNAVAILABLE'],
    [gas.getHotspotPhotoDataUri({}), 'ATTACHMENT_UNAVAILABLE'],
    [gas.getHotspotAudioData({}), 'ATTACHMENT_UNAVAILABLE'],
    [gas.saveHotspot(payload), 'SAVE_FAILED'],
    [gas.updateHotspot(payload), 'SAVE_FAILED'],
    [gas.deleteHotspot(payload), 'SAVE_FAILED'],
    [gas.bulkImportStudentSheet(payload), 'IMPORT_FAILED'],
    [gas.updateStudentSheetDropdowns(payload), 'IMPORT_FAILED']
  ]) {
    assert.equal(result.errorCode, code);
    assert.ok(result.error);
    if (code !== 'CONFIG_UNAVAILABLE') assert.equal(result.success, false);
    assert.doesNotMatch(JSON.stringify(result), hidden);
  }
  assert.throws(() => gas.saveHotspot({}), /EDIT_FORBIDDEN/);
});

test('a failed bulk commit releases the lock, hides the exception and never repeats a write', () => {
  const { gas, state, toasts } = menuApp();
  const payload = { __actor: gas.getEditAccess_().actorKey };
  const flushes = [];
  gas.SpreadsheetApp.flush = () => { flushes.push(state.locked); throw Error(secret); };
  assert.throws(() => gas.bulkImportStudentSheet(payload), { message: 'IMPORT_FAILED' });
  assert.deepEqual(flushes, [true]);
  assert.equal(state.locked, false);
  const result = gas.bulkImportStudentSheetFromMenu();
  assert.equal(result.errorCode, 'IMPORT_FAILED');
  assert.doesNotMatch(JSON.stringify([result, toasts]), hidden);
  assert.deepEqual(flushes, [true, true]);
  assert.equal(state.locked, false);
});

test('a failed toast cannot change a completed import into a failed operation or trigger a retry', () => {
  const { gas, parent } = menuApp();
  let imports = 0, notices = 0;
  gas.importDataFromStudentSheet_ = () => { imports++; return { success: true, count: 0 }; };
  parent.toast = () => { notices++; throw Error(secret); };
  const result = gas.bulkImportStudentSheetFromMenu();
  assert.equal(result.success, true);
  assert.equal(imports, 1);
  assert.equal(notices, 1);
});

test('safe validation feedback is retained while untrusted IDs and service errors stay out of save failures', () => {
  const { gas } = menuApp();
  const payload = { __actor: gas.getEditAccess_().actorKey, folderId: 'folder', orderedFileIds: [secret, secret] };
  const invalid = gas.reorderScenes(payload);
  assert.equal(invalid.errorCode, 'SAVE_FAILED');
  assert.match(invalid.error, /重複|duplicate/i);
  assert.doesNotMatch(JSON.stringify(invalid), hidden);
  gas.getHotspotStorageContext_ = () => { throw Error(secret); };
  const failure = gas.saveHotspot({ ...payload, label: 'test' });
  assert.equal(failure.errorCode, 'SAVE_FAILED');
  assert.doesNotMatch(JSON.stringify(failure), hidden);
});

test('RPC diagnostics do not log raw service exceptions or request paths', () => {
  const { gas } = menuApp();
  const logs = [];
  gas.console = { error: (...args) => logs.push(args), warn: (...args) => logs.push(args) };
  const payload = { __actor: gas.getEditAccess_().actorKey, label: 'test', fileId: secret };
  gas.getEditableSceneContext_ = gas.getHotspotStorageContext_ = () => { throw Error(secret); };
  assert.equal(gas.updateSceneSettings(payload).success, false);
  assert.equal(gas.saveHotspot(payload).success, false);
  assert.equal(gas.rollbackCreatedHotspotPhoto_({
    getId: () => 'file', setTrashed() { throw Error(secret); }
  }), false);
  assert.doesNotMatch(JSON.stringify(logs), hidden);
});

test('the audio editor bundle hides service failures and still requires edit access', () => {
  const { gas } = menuApp();
  const payload = { __actor: gas.getEditAccess_().actorKey };
  gas.HtmlService = { createHtmlOutputFromFile() { throw Error(secret); } };
  assert.throws(() => gas.getAudioVendorBundle(payload), { message: 'ATTACHMENT_UNAVAILABLE' });
  assert.throws(() => gas.getAudioVendorBundle({}), { message: 'EDIT_FORBIDDEN' });
});

test('a new sheet remains linked after a dropdown failure and its headers do not follow the menu', () => {
  const { gas, state, toasts, sheets } = menuApp('ja');
  const student = createSheet('Sheet1');
  const spreadsheet = {
    getActiveSheet: () => student, getSheetByName: () => student,
    getId: () => 'linked1234567890', getUrl: () => 'official'
  };
  let created = 0;
  gas.SpreadsheetApp.create = () => { created++; return spreadsheet; };
  gas.SpreadsheetApp.openById = () => spreadsheet;
  gas.DriveApp = { getFileById: () => ({ getParents: () => ({ next: () => ({}) }), moveTo() {} }) };
  const result = gas.createStudentSheetFromMenu();
  assert.equal(result.success, true);
  assert.equal(result.dropdownUpdated, false);
  assert.equal(result.errorCode, undefined);
  assert.match(toasts[0][0], /作成.*STUDENT_SHEET_URL.*入力規則/);
  assert.equal(student.__rows[0][1], 'Target scene');
  assert.equal(student.__rows[0][7], 'Status');
  assert.equal(sheets.get('config').__rows.find(row => row[0] === 'STUDENT_SHEET_URL')[1], 'official');
  assert.equal(created, 1);
  assert.equal(state.locked, false);
});

test('read failures do not disclose spreadsheet or Drive details through RPC exceptions or error stages', () => {
  const { gas, parent } = menuApp();
  const payload = { __actor: gas.getEditAccess_().actorKey };
  gas.getAppConfig_ = () => { throw Error(secret); };
  assert.equal(gas.getConfig().errorCode, 'CONFIG_UNAVAILABLE');
  gas.getHotspotReadContext_ = () => ({});
  const getSheet = parent.getSheetByName;
  parent.getSheetByName = name => {
    if (name === 'info') throw Error(secret);
    return getSheet(name);
  };
  assert.throws(() => gas.loadHotspots(payload), { message: 'SCENE_UNAVAILABLE' });
  gas.syncDriveFolderToScenes_ = () => { throw Object.assign(Error(secret), { sceneSyncStage: secret }); };
  const result = gas.getConfigFromFolder_('folder', true);
  assert.equal(result.errorCode, 'CONFIG_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(result), hidden);
});

test('a migration can resume in a different language and a change during confirmation still blocks writes', () => {
  const { gas, props, users, state, alerts, sheets } = legacyApp('ja');
  gas.prepareInstaller_('legacy');
  const before = props.HEMISPHERE_INSTALLER;
  gas.inspectMemberMigration_();
  assert.match(alerts.at(-1)[0], /準備中/);
  users[0]['hemisphere.language'] = 'en';
  gas.inspectMemberMigration_();
  assert.match(alerts.at(-1)[0], /in progress/i);
  state.answer = 'YES';
  state.onLock = () => sheets.get('scenes').appendRow(['c']);
  assert.throws(() => gas.migrateMembers_(), /MIGRATION_REQUIRED.*inspect/i);
  assert.equal(props.HEMISPHERE_INSTALLER, before);
  assert.equal(props.EDIT_KEY, secret);
  assert.equal(state.locked, false);
  state.onLock = null;
  gas.migrateMembers_();
  assert.equal(JSON.parse(props.HEMISPHERE_INSTALLER).mode, 'members');
});
