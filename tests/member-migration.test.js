const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createSession } = require('./helpers/access-fixtures');
const { installMenuPack } = require('./helpers/i18n');

const code = fs.readFileSync(path.resolve(__dirname, '../Code.js'), 'utf8');
const installer = 'installer@example.test';
const bindingKey = 'HEMISPHERE_INSTALLER';
const ownerColumns = ['hotspotId', 'memberId', 'groupIdAtCreation'];

function legacyTour() {
  const session = createSession(installer);
  const properties = {
    EDIT_KEY: 'old-secret', EDIT_URL: 'old-url', STUDENT_SHEET_ID: 'import-sheet',
    HOTSPOT_PHOTO_FOLDER_ID: 'photos', HOTSPOT_AUDIO_FOLDER_ID: 'audio'
  };
  const rows = {
    config: [
      ['設定項目', '値', '説明'], ['EDIT_KEY', 'old-secret', ''], [' EDIT_KEY ', 'other-secret', ''],
      ['WEB_APP_URL', 'https://example.test/exec', ''], ['EDIT_URL', '=B2', ''],
      ['EXTRA', '=B4', 'custom'], ['STUDENT_SHEET_URL', 'import-url', '']
    ],
    info: [
      ['保存日時', '画像ID', 'ラベル', '説明', 'リンクURL', 'Pitch', 'Yaw', '形状', '色', 'アイコン', '写真ID', 'ジャンプ先ID', 'ID', '音声ID'],
      ['date', 'scene', 'label', '', '', 0, 1, '', '', '', 'photo', 'target', 'old-id', 'audio'],
      ['date', 'scene', 'another', '', '', 1, 2, '', '', '', 'photo', '', '', '']
    ],
    scenes: [['DriveファイルID', '表示名'], ['scene', 'name'], ['', '', '', '', false]]
  };
  const metadata = [], events = [], alerts = [];
  const state = { id: 'parent', script: 'script', answer: 'YES', menu: true, locked: false, owner: installer };
  function write(event) {
    assert.equal(state.locked, true, event);
    events.push(event);
    state.onWrite?.(event);
  }
  function sheet(name) {
    const data = rows[name];
    if (!data) return null;
    return {
      getLastRow: () => data.length,
      getLastColumn: () => Math.max(0, ...data.map(row => row.length)),
      getDataRange() { return this.getRange(1, 1, data.length, this.getLastColumn()); },
      getRange(row, column, height = 1, width = 1) {
        const values = () => Array.from({ length: height }, (_, y) =>
          Array.from({ length: width }, (_, x) => data[row + y - 1]?.[column + x - 1] ?? ''));
        return {
          getValues: values,
          getFormulas: () => values().map(line => line.map(v => String(v).startsWith('=') ? v : '')),
          setValues(lines) {
            write('set:' + name);
            lines.forEach((line, y) => {
              const target = data[row + y - 1] ??= [];
              line.forEach((v, x) => { target[column + x - 1] = v; });
            });
          },
          clearContent() { this.setValues(values().map(line => line.map(() => ''))); }
        };
      }
    };
  }
  const parent = {
    getId: () => state.id, getSheetByName: sheet,
    insertSheet(name) { write('insert:' + name); assert.ok(!rows[name]); rows[name] = []; return sheet(name); },
    getDeveloperMetadata: () => metadata,
    addDeveloperMetadata(key, value) {
      write('metadata');
      metadata.push({ getKey: () => key, getValue: () => value });
    }
  };
  const ui = {
    Button: { YES: 'YES' }, ButtonSet: { YES_NO: 'YES_NO', OK: 'OK' },
    alert(title, message, buttons) {
      assert.equal(state.locked, false);
      alerts.push([title, message]);
      if (buttons === 'YES_NO') return state.answer;
    }
  };
  const gas = vm.createContext({
    Session: session, ScriptApp: { getScriptId: () => state.script },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => properties[key] ?? null, getProperties: () => ({ ...properties }),
      setProperty(key, value) { write(JSON.parse(value).mode); properties[key] = value; },
      deleteProperty(key) { write('delete:' + key); delete properties[key]; }
    }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => parent,
      getUi() { if (!state.menu) throw new Error('No UI'); return ui; },
      DeveloperMetadataVisibility: { DOCUMENT: 'DOCUMENT' },
      flush() { write('flush'); }
    },
    LockService: { getScriptLock: () => ({
      tryLock() {
        assert.equal(state.locked, false);
        state.locked = true;
        state.onLock?.();
        return true;
      },
      releaseLock() { state.locked = false; }
    }) },
    Drive: {
      Files: { get: () => ({ ownedByMe: true, shared: false }) },
      Permissions: { list: () => ({ permissions: [{ role: 'owner', type: 'user', emailAddress: state.owner }] }) }
    },
    Utilities: { getUuid: () => 'secret-id', computeHmacSha256Signature: value => value, base64EncodeWebSafe: () => 'actor' }
  });
  vm.runInContext(code, gas, { filename: 'Code.js' });
  const binding = () => JSON.parse(properties[bindingKey] || 'null');
  return { gas, session, state, rows, properties, metadata, binding, alerts, events };
}

test('ordinary setup cannot claim an existing tour and unbound users cannot edit', () => {
  const { gas, events } = legacyTour();
  assert.equal(gas.getEditAccess_().canEdit, false);
  assert.throws(() => gas.setupSheets(), /MIGRATION_REQUIRED|移行/);
  assert.deepEqual(events, []);
});

test('inspection counts actual rows, duplicate legacy keys and properties without writing or disclosing values', () => {
  const { gas, alerts, events } = legacyTour();
  const summary = gas.inspectMemberMigration_();
  assert.deepEqual({ ...summary, issues: [...summary.issues] }, {
    scenes: 1, hotspots: 2, configKeys: 3, propertyKeys: 2, issues: []
  });
  assert.doesNotMatch(JSON.stringify(alerts), /@|old-secret|old-url|other-secret|import-sheet|old-id|https:/);
  assert.deepEqual(events, []);
});

test('only explicit confirmation of backup, target and retirement of old deployments starts migration', () => {
  for (const answer of ['NO', 'CLOSE', undefined]) {
    const { gas, state, alerts, events } = legacyTour();
    installMenuPack(gas, 'ja');
    state.answer = answer;
    gas.migrateMembers_({ confirmed: true });
    for (const term of ['親', '配布版', '共有', 'バックアップ', '旧デプロイ', '旧URL', '旧トークン']) {
      assert.ok(JSON.stringify(alerts).includes(term), term);
    }
    assert.deepEqual(events, []);
  }
});

test('migration preserves tour data, import and media references and never attributes legacy work', () => {
  const { gas, rows, binding, session, properties, events, state } = legacyTour();
  const before = structuredClone(rows);
  state.onWrite = event => {
    assert.equal(gas.getEditAccess_().canEdit, false, event);
  };
  gas.migrateMembers_();
  assert.equal(state.locked, false);
  assert.deepEqual(events.slice(-2), ['flush', 'members']);
  assert.equal(binding().mode, 'members');
  assert.equal(binding().source, 'legacy');
  assert.equal(gas.getEditAccess_().canManage, true);
  assert.deepEqual(rows.info, before.info);
  assert.deepEqual(rows.scenes, before.scenes);
  assert.deepEqual(rows.config.filter(row => row.some(Boolean)),
    [before.config[0], before.config[3], before.config[5], before.config[6]]);
  assert.deepEqual(rows.hotspotOwners, [ownerColumns]);
  assert.deepEqual(rows.members, [['memberId', 'email', 'groupId', 'scope', 'disabled']]);
  assert.deepEqual(rows.groups, [['groupId', 'name', 'disabled']]);
  const { HEMISPHERE_INSTALLER, ...remaining } = properties;
  assert.deepEqual(remaining, {
    STUDENT_SHEET_ID: 'import-sheet', HOTSPOT_PHOTO_FOLDER_ID: 'photos', HOTSPOT_AUDIO_FOLDER_ID: 'audio'
  });
  const owner = { __actor: gas.getEditAccess_().actorKey };
  for (const old of [{ editKey: 'old-secret' }, { __editToken: 'old-token' }]) {
    assert.throws(() => gas.requireAction_('saveHotspot', { ...owner, ...old }), /EDIT_FORBIDDEN/);
  }
  session.activeEmail = 'student@example.test';
  assert.equal(gas.getEditAccess_().canEdit, false);
});

test('the installer must review changed counts after confirmation and before any write', () => {
  const { gas, state, rows, events } = legacyTour();
  state.onLock = () => { rows.config.push(['EDIT_URL', 'new-old-url', '']); };
  assert.throws(() => gas.migrateMembers_(), /^Error: MIGRATION_REQUIRED: .*Inspect before migration/);
  assert.deepEqual(events, []);
  assert.equal(state.locked, false);
});

for (const stage of ['metadata', 'set:members', 'set:hotspotOwners', 'delete:EDIT_URL', 'members']) {
  test('interruption at ' + stage + ' leaves editing closed, resumes with the same binding and fresh consent', () => {
    const { gas, state, binding, events, rows, properties } = legacyTour();
    const before = structuredClone(rows.info);
    state.onWrite = event => { if (event === stage) throw new Error('interrupted'); };
    assert.throws(() => gas.migrateMembers_(), /interrupted/);
    assert.equal(state.locked, false);
    assert.equal(gas.getEditAccess_().canEdit, false);
    const pending = binding();
    assert.equal(pending.mode, stage === 'metadata' ? 'binding' : 'migrating');
    assert.throws(() => gas.setupSheets(), /MIGRATION_REQUIRED|移行/);
    events.length = 0;
    state.onWrite = undefined;
    state.answer = 'NO';
    gas.migrateMembers_();
    assert.deepEqual(events, []);
    state.answer = 'YES';
    gas.migrateMembers_();
    assert.equal(binding().mode, 'members');
    assert.equal(binding().actorSecret, pending.actorSecret);
    assert.deepEqual(rows.info, before);
    assert.equal(properties.EDIT_KEY, undefined);
    assert.equal(properties.EDIT_URL, undefined);
    assert.ok(!events.includes('binding'));
  });
}

for (const [name, change] of [
  ['leftover config', app => { app.rows.config.push(['EDIT_URL', 'stale', '']); }],
  ['leftover property', app => { app.properties.EDIT_KEY = ''; }],
  ['unexpected owner column', app => { app.rows.hotspotOwners[0].push('extra'); }],
  ['owner record', app => { app.rows.hotspotOwners.push(['old-id', 'm1', '']); }],
  ['formula', app => { app.rows.hotspotOwners[0][0] = '=A2'; }],
  ['valid but unexpected member', app => { app.rows.members.push(['m1', 's@example.test', '', 'self', false]); }],
  ['invalid roster', app => { app.rows.groups[0][2] = 'changed'; }],
  ['changed permissions', app => { app.state.owner = 'other@example.test'; }]
]) {
  test('activation rejects ' + name + ' after the final flush', () => {
    const app = legacyTour();
    app.state.onWrite = event => {
      if (event === 'flush' && app.binding().mode === 'migrating') change(app);
    };
    assert.throws(() => app.gas.migrateMembers_());
    assert.equal(app.binding().mode, 'migrating');
    assert.equal(app.gas.getEditAccess_().canEdit, false);
    assert.equal(app.state.locked, false);
  });
}

test('bad legacy headers are reported before the first write', () => {
  const { rows, gas, events } = legacyTour();
  rows.info[0][12] = 'unexpected';
  assert.match(gas.inspectMemberMigration_().issues.join(), /info/);
  assert.throws(() => gas.migrateMembers_(), /info/);
  assert.deepEqual(events, []);
});

test('a pending migration refuses a copied roster or owner and leaves removed secrets absent', () => {
  const { gas, state, binding, rows, events, properties } = legacyTour();
  state.onWrite = event => { if (event === 'members') throw new Error('interrupted'); };
  assert.throws(() => gas.migrateMembers_(), /interrupted/);
  state.onWrite = undefined;
  rows.hotspotOwners.push(['old-id', 'm1', '']);
  rows.members.push(['m1', 'student@example.test', '', 'all', false]);
  events.length = 0;
  assert.match(gas.inspectMemberMigration_().issues.join(), /members.*hotspotOwners/);
  assert.throws(() => gas.migrateMembers_(), /members/);
  assert.equal(binding().mode, 'migrating');
  assert.equal(gas.getEditAccess_().canEdit, false);
  assert.deepEqual(events, []);
  assert.equal(properties.EDIT_KEY, undefined);
  assert.equal(properties.EDIT_URL, undefined);
  assert.equal(rows.config.some(row => String(row[0]).trim().startsWith('EDIT_')), false);
});

test('web, anonymous, non-owner and a different account while waiting for the lock have no write path', () => {
  for (const change of [
    app => { app.state.menu = false; },
    app => { app.session.activeEmail = ''; },
    app => { app.session.activeEmail = 'other@example.test'; },
    app => { app.state.onLock = () => { app.session.activeEmail = app.session.effectiveEmail = app.state.owner = 'other@example.test'; }; }
  ]) {
    const app = legacyTour();
    change(app);
    assert.throws(() => app.gas.migrateMembers_());
    assert.throws(() => app.gas.setupSheets());
    assert.deepEqual(app.events, []);
  }
});

test('missing or changed binding records and copies cannot resume or acquire fresh rights', () => {
  for (const change of [
    app => { app.state.id = 'copy'; }, app => { app.state.script = 'copy'; },
    app => { delete app.properties[bindingKey]; }, app => { app.metadata.length = 0; },
    app => { app.session.activeEmail = app.session.effectiveEmail = app.state.owner = 'other@example.test'; }
  ]) {
    const app = legacyTour();
    app.state.onWrite = event => { if (event === 'members') throw new Error('interrupted'); };
    assert.throws(() => app.gas.migrateMembers_(), /interrupted/);
    app.state.onWrite = undefined;
    app.events.length = 0;
    change(app);
    assert.throws(() => app.gas.migrateMembers_());
    assert.throws(() => app.gas.setupSheets());
    assert.deepEqual(app.events, []);
    assert.equal(app.gas.getEditAccess_().canEdit, false);
  }
});

test('repeated migration never rebinds or resets later grants, suspensions or authors', () => {
  const { gas, rows, events, properties } = legacyTour();
  gas.migrateMembers_();
  rows.members.push(['m1', 's@example.test', '', 'self', true]);
  rows.hotspotOwners.push(['new-id', 'm1', '']);
  events.length = 0;
  const before = structuredClone({ rows, properties });
  assert.throws(() => gas.migrateMembers_(), /EDIT_FORBIDDEN|移行済/);
  assert.deepEqual(events, []);
  assert.deepEqual({ rows, properties }, before);
});
