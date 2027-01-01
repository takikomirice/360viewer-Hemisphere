const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createMemberApp } = require('./helpers/member-app');
const { createClock } = require('./helpers/access-fixtures');
const { createI18n, localizedText } = require('./helpers/i18n');

const rootDir = path.resolve(__dirname, '..');
const codePath = path.join(rootDir, 'Code.js');
const appPath = path.join(rootDir, 'App.html');
const indexPath = path.join(rootDir, 'Index.html');
const readmePath = path.join(rootDir, 'README.md');

function createConfigSheet(configValues = {}) {
  const rows = [
    ['設定項目', '値', '説明'],
    ...Object.entries(configValues).map(([key, value]) => [key, value, ''])
  ];

  function makeRange(row, col, numRows = 1, numCols = 1) {
    return {
      getValues() {
        return rows.slice(row - 1, row - 1 + numRows)
          .map((sourceRow) => sourceRow.slice(col - 1, col - 1 + numCols));
      },
      getFormulas() {
        return this.getValues().map((sourceRow) => sourceRow.map((value) =>
          typeof value === 'string' && value.startsWith('=') ? value : ''
        ));
      },
      setValue(value) {
        while (rows.length < row) rows.push([]);
        rows[row - 1][col - 1] = value;
        return this;
      },
      setValues(values) {
        values.forEach((sourceRow, rowOffset) => {
          const targetRowIndex = row - 1 + rowOffset;
          while (rows.length <= targetRowIndex) rows.push([]);
          sourceRow.forEach((value, colOffset) => {
            rows[targetRowIndex][col - 1 + colOffset] = value;
          });
        });
        return this;
      },
      clearContent() {
        for (let rowOffset = 0; rowOffset < numRows; rowOffset++) {
          for (let colOffset = 0; colOffset < numCols; colOffset++) {
            const targetRowIndex = row - 1 + rowOffset;
            while (rows.length <= targetRowIndex) rows.push([]);
            rows[targetRowIndex][col - 1 + colOffset] = '';
          }
        }
        return this;
      },
      setFontWeight() { return this; },
      setBackground() { return this; }
    };
  }

  return {
    __rows: rows,
    getName() { return 'config'; },
    getMaxRows() { return 1000; },
    getLastColumn() { return Math.max(...rows.map(row => row.length)); },
    getLastRow() {
      return rows.length;
    },
    getRange(row, col, numRows, numCols) {
      return makeRange(row, col, numRows, numCols);
    },
    appendRow(row) {
      rows.push(row);
    },
    setColumnWidth() {},
    setFrozenRows() {}
  };
}

function loadCode(
  cacheValues = {},
  scriptProperties = {},
  configValues = {},
  scriptUrl = 'https://script.google.com/macros/s/xxxxx/exec',
  htmlSources = {}
) {
  const code = fs.readFileSync(codePath, 'utf8');
  const configSheet = createConfigSheet(configValues);
  const activeSpreadsheet = {
    getId() {
      return 'container-spreadsheet-id';
    },
    getSheetByName(name) {
      return name === 'config' ? configSheet : null;
    },
    insertSheet(name) {
      return name === 'config' ? configSheet : createConfigSheet();
    }
  };
  const context = {
    console,
    __cacheValues: cacheValues,
    __cachePuts: [],
    __createdTemplate: null,
    __configSheet: configSheet,
    __scriptUrlCalls: 0,
    __htmlFileReads: [],
    CacheService: {
      getScriptCache() {
        return {
          put(key, value, ttlSeconds) {
            context.__cachePuts.push({ key, value, ttlSeconds });
            context.__cacheValues[key] = value;
          },
          get(key) {
            return context.__cacheValues[key] || null;
          }
        };
      }
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createHtmlOutputFromFile(name) {
        context.__htmlFileReads.push(name);
        const content = Object.prototype.hasOwnProperty.call(htmlSources, name)
          ? htmlSources[name]
          : fs.readFileSync(path.join(rootDir, `${name}.html`), 'utf8');
        return {
          getContent() {
            return content;
          }
        };
      },
      createTemplate(source) {
        assert.match(source, /Google内の画像配信比較/);
        return this.createTemplateFromFile(null);
      },
      createTemplateFromFile(name) {
        const template = {
          name,
          evaluate() {
            context.__createdTemplate = this;
            return {
              metaTags: [],
              addMetaTag(name, content) {
                this.metaTags.push({ name, content });
                return this;
              },
              setTitle(title) {
                this.title = title;
                return this;
              },
              setXFrameOptionsMode(mode) {
                this.xFrameOptionsMode = mode;
                return this;
              }
            };
          }
        };
        context.__createdTemplate = template;
        return template;
      }
    },
    PropertiesService: {
      getScriptProperties() {
        return {
          getProperty(key) {
            return Object.prototype.hasOwnProperty.call(scriptProperties, key)
              ? scriptProperties[key]
              : null;
          },
          setProperty(key, value) {
            scriptProperties[key] = value;
          }
        };
      }
    },
    SpreadsheetApp: {
      getActiveSpreadsheet() {
        return activeSpreadsheet;
      }
    },
    ScriptApp: {
      getService() {
        return {
          getUrl() {
            context.__scriptUrlCalls += 1;
            return scriptUrl;
          }
        };
      }
    }
  };
  vm.createContext(context);
  vm.runInContext(code, context, { filename: 'Code.js' });
  context.resolveActor_ = () => ({ role: 'editor', actorKey: 'current' });
  return context;
}

function getFunctionBody(source, functionName) {
  const fnStart = source.indexOf(`function ${functionName}(`);
  assert.notEqual(fnStart, -1, `${functionName} should exist`);
  const bodyStart = source.indexOf('{', fnStart);
  let depth = 0;
  for (let i = bodyStart; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}') depth--;
    if (depth === 0) return source.slice(bodyStart + 1, i);
  }
  throw new Error(`Could not parse ${functionName}`);
}

test('doGet adds the mobile viewport meta tag to the GAS HtmlOutput', () => {
  const context = loadCode();

  const output = context.doGet({ parameter: { mode: 'public' } });

  assert.deepEqual(output.metaTags, [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' }
  ]);
});

test('configured web app URL prefers config sheet and normalizes query, hash, and trailing slash', () => {
  const context = loadCode({}, {}, {
    WEB_APP_URL: '  https://script.google.com/a/macros/e.osakamanabi.jp/s/deploy-id/exec?mode=edit#x  '
  });

  assert.equal(typeof context.getConfiguredWebAppUrl_, 'function');
  assert.equal(
    context.getConfiguredWebAppUrl_(),
    'https://script.google.com/a/macros/e.osakamanabi.jp/s/deploy-id/exec'
  );
});

test('configured web app URL never falls back to ScriptApp when config is absent', () => {
  const context = loadCode(
    {},
    {},
    {},
    'https://script.google.com/a/e.osakamanabi.jp/macros/s/fallback-id/exec?foo=bar'
  );

  assert.equal(context.getConfiguredWebAppUrl_(), '');
  assert.equal(context.__scriptUrlCalls, 0);
  assert.doesNotMatch(fs.readFileSync(codePath, 'utf8'), /ScriptApp\.getService\(\)\.getUrl\(\)/);
});

test('config setup prepares a WEB_APP_URL row without overwriting existing values', () => {
  const code = fs.readFileSync(codePath, 'utf8');
  const initBody = getFunctionBody(code, 'initializeConfigSheet_');
  const setupBody = getFunctionBody(code, 'setupSheets');

  assert.match(code, /const WEB_APP_URL_CONFIG_KEY\s*=\s*'WEB_APP_URL'/);
  assert.match(initBody, /repairConfigSheet_\(/);
  assert.match(setupBody, /repairConfigSheet_\(/);

  const context = loadCode({}, {}, {
    WEB_APP_URL: 'https://example.test/exec'
  });
  context.ensureWebAppUrlConfig_();

  const webAppRows = context.__configSheet.__rows.filter((row) => row[0] === 'WEB_APP_URL');
  assert.equal(webAppRows.length, 1);
  assert.equal(webAppRows[0][1], 'https://example.test/exec');
  assert.ok(!context.__configSheet.__rows.some(row => ['EDIT_KEY', 'EDIT_URL'].includes(row[0])));
});

test('getConfig reuses one config read when resolving execUrl', () => {
  const code = fs.readFileSync(codePath, 'utf8');
  const body = getFunctionBody(code, 'getConfig');

  assert.match(body, /const appConfig\s*=\s*getAppConfig_\(\)/);
  assert.match(body, /getConfiguredWebAppUrl_\(appConfig\)/);
  assert.equal((body.match(/getAppConfig_\(\)/g) || []).length, 1);
  assert.doesNotMatch(body, /ScriptApp\.getService\(\)\.getUrl\(\)/);
});

test('initial app include removes the complete audio vendor region while other includes remain unchanged', () => {
  const context = loadCode();

  const includedApp = context.include('App');
  assert.deepEqual(context.__htmlFileReads, ['App']);
  assert.equal(/AUDIO_VENDOR_/.test(includedApp), false);
  assert.equal(/globalThis\.Mediabunny\s*=/.test(includedApp), false);

  const includedStyles = context.include('Styles');
  assert.equal(includedStyles, fs.readFileSync(path.join(rootDir, 'Styles.html'), 'utf8'));
  assert.deepEqual(context.__htmlFileReads, ['App', 'Styles']);
});

test('audio vendor boundaries survive HtmlService removing HTML comments', () => {
  const appAfterHtmlService = fs.readFileSync(appPath, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const context = loadCode(
    {}, {}, {}, undefined,
    { App: appAfterHtmlService }
  );

  const includedApp = context.include('App');
  assert.equal(/globalThis\.Mediabunny\s*=/.test(includedApp), false);

  const response = context.getAudioVendorBundle({ __actor: 'current' });
  assert.equal(response.version, '1.50.8');
  assert.match(response.source, /globalThis\.Mediabunny\s*=/);
  assert.match(response.source, /globalThis\.MediabunnyMp3Encoder\s*=/);
});

test('getAudioVendorBundle authenticates before reading app and returns the exact generated payload', () => {
  const syncVendor = require('../scripts/sync-audio-vendor');
  assert.equal(typeof syncVendor.extractAppVendorSource, 'function');
  const expectedSource = syncVendor.extractAppVendorSource(fs.readFileSync(appPath, 'utf8'));
  const valid = loadCode();

  const response = valid.getAudioVendorBundle({ __actor: 'current' });
  assert.equal(response.version, '1.50.8');
  assert.equal(response.source, expectedSource);
  assert.deepEqual(valid.__htmlFileReads, ['App']);

  const invalid = loadCode({}, { EDIT_KEY: 'class-key' });
  assert.throws(
    () => invalid.getAudioVendorBundle({ __editToken: 'invalid-token' }),
    /EDIT_FORBIDDEN/
  );
  assert.deepEqual(invalid.__htmlFileReads, [], 'invalid authentication must not read App.html');
});

test('getAudioVendorBundle rejects duplicate, reordered, or malformed marker regions', () => {
  const probe = loadCode();
  assert.equal(typeof probe.getAudioVendorBundle, 'function');
  const app = fs.readFileSync(appPath, 'utf8');
  const startMarker = 'AUDIO_VENDOR_BUNDLE_START';
  const endMarker = 'AUDIO_VENDOR_BUNDLE_END';
  const malformedSources = [
    app.replace(startMarker, `${startMarker}\n${startMarker}`),
    app.replace(
      new RegExp(`${startMarker}[\\s\\S]*?${endMarker}`),
      `${endMarker}\n<script>\nbad\n</script>\n${startMarker}`
    ),
    app.replace('<script>\n', '<script data-vendor="audio">\n')
  ];

  malformedSources.forEach((malformedApp) => {
    const context = loadCode(
      {}, {}, {}, undefined,
      { App: malformedApp }
    );
    assert.throws(
      () => context.getAudioVendorBundle({ __actor: 'current' }),
      /marker|region|script/i
    );
    assert.deepEqual(context.__htmlFileReads, ['App']);
  });
});

test('toggleMode checks canEdit before entering edit mode', () => {
  const app = fs.readFileSync(appPath, 'utf8');
  const fnStart = app.indexOf('function toggleMode(');
  assert.notEqual(fnStart, -1, 'toggleMode should exist');
  const bodyStart = app.indexOf('{', fnStart);
  const firstChunk = app.slice(bodyStart + 1, bodyStart + 240);

  assert.match(firstChunk, /canEdit/, 'toggleMode should guard editing with canEdit');
});


const student = 'student@example.test';
const seed = { members: [['m1', student, '', 'self', false]] };
const legacyKey = 'legacy-key-fixture-47';
const oldToken = 'old-token-fixture-89';

for (const params of [{}, { mode: 'public' }, { mode: 'internal' }, { mode: 'edit', deliveryLab: '1' },
  { mode: 'edit', editKey: legacyKey }, { mode: 'edit', editKey: '' }, { mode: 'edit', __editToken: oldToken }]) {
  test('view-only HTML skips identity, roster and cache for ' + JSON.stringify(params), () => {
    const { gas, state } = createMemberApp(seed);
    const html = loadCode();
    gas.HtmlService = html.HtmlService;
    let checks = 0;
    gas.getEditAccess_ = () => { checks++; };
    const output = gas.doGet({ parameter: params });
    assert.equal(checks, 0);
    assert.deepEqual(state.reads, []);
    assert.equal(html.__createdTemplate.editAccess, null);
    assert.equal(output.xFrameOptionsMode, params.mode === 'edit' ? undefined : 'ALLOWALL');
    const template = JSON.stringify(html.__createdTemplate);
    assert.equal(template.includes(legacyKey), false);
    assert.equal(template.includes(oldToken), false);
    assert.doesNotMatch(template, /@example|m1|editKey|__editToken/);
  });
}

test('only the normal edit entry includes opaque, non-embeddable edit capabilities', () => {
  const { gas, session } = createMemberApp(seed);
  const html = loadCode();
  gas.HtmlService = html.HtmlService;
  for (const email of [session.activeEmail, student, '']) {
    session.activeEmail = email;
    const output = gas.doGet({ parameter: { mode: 'edit' } });
    assert.equal(output.xFrameOptionsMode, undefined);
    assert.deepEqual(html.__createdTemplate.editAccess, gas.getEditAccess_());
    assert.doesNotMatch(JSON.stringify(html.__createdTemplate), /@example|"m1"|"self"|memberId|groupId/);
  }
});

test('old keys and tokens cannot authorize even with a matching legacy cache and registered user', () => {
  const gas = loadCode({ EDIT_TOKEN_old: 'edit-key:legacy' }, { EDIT_KEY: 'legacy' }, { EDIT_KEY: 'legacy' });
  assert.equal(gas.refreshEditToken, undefined);
  assert.equal(gas.assertEditToken_, undefined);
  for (const payload of [{ __editToken: 'old' }, { editKey: 'legacy' }, { __actor: 'current', __editToken: 'old' }]) {
    assert.throws(() => gas.getAudioVendorBundle(payload), /EDIT_FORBIDDEN/);
  }
  assert.deepEqual(gas.__htmlFileReads, []);
  assert.deepEqual(gas.__cachePuts, []);
});

test('same tab remains editable after six hours, next day and day 30 without cache or renewal', () => {
  const { gas, session, roster } = createMemberApp(seed);
  session.activeEmail = student;
  const clock = createClock();
  gas.Date = clock.Date;
  const payload = { __actor: gas.getEditAccess_().actorKey };
  const html = loadCode();
  gas.HtmlService = html.HtmlService;
  for (const hours of [7, 17, 29 * 24]) {
    clock.advance(hours * 3600000);
    gas.CacheService = undefined;
    assert.equal(gas.getEditAccess_().actorKey, payload.__actor);
    assert.equal(gas.requireAction_('saveHotspot', payload).memberId, 'm1');
    assert.equal(gas.getAudioVendorBundle(payload).version, '1.50.8');
  }
  roster.getSheetByName('members').getRange(2, 5).setValue(true);
  assert.throws(() => gas.getAudioVendorBundle(payload), /EDIT_FORBIDDEN/);
  session.activeEmail = 'other@example.test';
  assert.throws(() => gas.getAudioVendorBundle(payload), /ACCOUNT_CHANGED/);
  session.activeEmail = '';
  assert.throws(() => gas.getAudioVendorBundle(payload), /IDENTITY_UNAVAILABLE/);
  assert.equal(html.__htmlFileReads.length, 3);
});

test('language preferences and a next-day visit preserve the actor, roster selection and confirmation', () => {
  const { gas, session, roster } = createMemberApp({ ...seed, groups: [['blue', '青班', false]] });
  const clock = createClock();
  gas.Date = clock.Date;
  let language = 'en';
  gas.PropertiesService.getUserProperties = () => ({ getProperty: () => language });
  session.getActiveUserLocale = () => language;
  const owner = gas.getEditAccess_();
  const selected = { __actor: owner.actorKey, emails: [student, 'second@example.test'], groupId: 'blue', scope: 'group' };
  const preview = gas.previewMemberImport(selected);
  language = 'ja';
  clock.advance(24 * 3600000);
  assert.deepEqual(gas.getEditAccess_(), owner);
  assert.deepEqual(gas.previewMemberImport(selected), preview);
  assert.deepEqual(roster.writes, []);
  assert.equal(gas.commitMemberImport({ ...selected, confirmation: preview.confirmation }).added, 1);
  assert.deepEqual(roster.writes[0].values[0].slice(1), ['second@example.test', 'blue', 'group', false]);
  session.activeEmail = 'second@example.test';
  const editor = gas.getEditAccess_();
  assert.equal(editor.canEdit, true);
  assert.equal(editor.canManage, false);
  language = 'en';
  clock.advance(24 * 3600000);
  assert.deepEqual(gas.getEditAccess_(), editor);
  assert.equal(gas.requireAction_('saveHotspot', { __actor: editor.actorKey }).groupId, 'blue');
  assert.throws(() => gas.listMembers({ __actor: editor.actorKey }), /OWNER_ONLY/);
  assert.equal(roster.writes.length, 1);
});

test('both guides and the page use the keyless edit entrance', () => {
  const forbidden = /EDIT_KEY|EDIT_URL|editKey=|__EDIT_TOKEN__|refreshEditToken/;
  for (const name of [readmePath, path.join(rootDir, 'README.ja.md')]) {
    const text = fs.readFileSync(name, 'utf8');
    assert.match(text, /\/exec\?mode=edit\b/);
    assert.match(text, /\/exec\?mode=public\b/);
    assert.doesNotMatch(text, forbidden);
  }
  const index = fs.readFileSync(indexPath, 'utf8');
  assert.doesNotMatch(index, forbidden);
  for (const language of ['en', 'ja']) {
    const i18n = createI18n(language);
    for (const id of ['view-only-notice', 'edit-access-warning']) {
      const notice = index.match(new RegExp('<div[^>]*id="' + id + '"[\\s\\S]*?</div>'))[0];
      const text = localizedText(notice, i18n);
      assert.match(text, /\/exec\?mode=edit\b/);
      assert.doesNotMatch(text, forbidden);
    }
  }
});

test('both guides link to each other and distinguish the base installation from the optional pack', () => {
  const links = '[English](README.md) | [日本語](README.ja.md)';
  for (const name of ['README.md', 'README.ja.md']) {
    const text = fs.readFileSync(path.join(rootDir, name), 'utf8');
    assert.ok(text.split(/\r?\n/).slice(0, 4).includes(links), name);
    assert.doesNotMatch(text, /README\.en\.md/);
    const setup = text.split(/^## /m)[1];
    assert.match(setup, name === 'README.md' ? /five English files[\s\S]+six files/ : /5本[\s\S]+6本/);
    for (const file of ['Code.js', 'App.html', 'Index.html', 'Styles.html',
      'appsscript.json', 'Ja.js']) {
      assert.ok(setup.includes('](' + file + ')'), name + ' setup missing link to ' + file);
    }
    assert.match(setup, /Code\.js.*Code\.gs/);
    assert.match(setup, /Ja\.js.*Ja\.gs/);
    assert.match(setup, /Hemisphere → Set up or update/);
    assert.match(setup, /IMAGE_DRIVE_URL[\s\S]+WEB_APP_URL/);
    const guide = name === 'README.md' ? 'docs/guide.md' : 'docs/guide.ja.md';
    assert.ok(text.includes('](' + guide + ')'), name + ' must link to its user guide');
    const details = fs.readFileSync(path.join(rootDir, guide), 'utf8');
    assert.match(details, /--pack=none/);
    assert.match(details, /--pack=ja/);
    assert.doesNotMatch(details, /EDIT_KEY|EDIT_URL|editKey=|__EDIT_TOKEN__|refreshEditToken/);
  }
});
