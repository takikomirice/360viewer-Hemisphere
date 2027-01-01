const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const { createMemberApp } = require('./helpers/member-app');
const { renderPage } = require('./browser/harness-server');

function app(withPack = true) {
  const { gas, state, session } = createMemberApp({
    members: [['member', 'editor@example.test', '', 'self', false]]
  });
  gas.HtmlService = {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
    createTemplate(source) {
      return { ...this.createTemplateFromFile(null), source };
    },
    createTemplateFromFile: file => ({
      file, evaluate() { return this; }, addMetaTag() { return this; },
      setTitle() { return this; }, setXFrameOptionsMode() { return this; }
    })
  };
  if (withPack) vm.runInContext(fs.readFileSync(require.resolve('../Ja.js'), 'utf8'), gas);
  return { gas, state, session };
}

function bundle(gas, parameter = {}) {
  const html = gas.doGet({ parameter });
  assert.equal(html.file, 'Index');
  assert.equal(typeof html.i18nJson, 'string');
  return JSON.parse(html.i18nJson);
}

function assertScope({ en, pack }, scope) {
  assert.equal(en['common.cancel'], 'Cancel');
  assert.equal(pack.messages['common.cancel'], 'キャンセル');
  assert.deepEqual(Object.keys(en).sort(), Object.keys(pack.messages).sort());
  for (const map of [en, pack.messages]) {
    assert.ok(map['view.sceneCount']);
    assert.equal('edit.preview' in map, scope !== 'view');
    assert.equal('edit.manage.members' in map, scope === 'manage');
    assert.ok(Object.keys(map).every(id => !id.startsWith('server.') &&
      (scope !== 'view' || !id.startsWith('edit.')) &&
      (scope === 'manage' || !id.startsWith('edit.manage.'))));
  }
}

test('public, internal, diagnostic and old links require no actor or roster lookup', () => {
  const { gas, state } = app();
  gas.getEditAccess_ = () => assert.fail('unexpected authentication');
  for (const query of [{}, { mode: 'public' }, { mode: 'internal' }, { mode: 'edit', editKey: '' },
    { mode: 'edit', __editToken: 'legacy' }, { mode: 'other', canManage: 'true' }]) {
    assertScope(bundle(gas, query), 'view');
  }
  const lab = gas.doGet({ parameter: { mode: 'edit', deliveryLab: '1' } });
  assert.equal(lab.file, null);
  assert.match(lab.source, /Google内の画像配信比較/);
  assert.match(lab.source, /HemisphereProgressive\.visibleTiles/);
  assert.doesNotMatch(lab.source, /<\?|__I18N__|__EDIT_ACCESS__/);
  assert.equal(lab.i18nJson, undefined);
  assert.deepEqual(state.reads, []);
});

test('the same access check gates both languages, with no extra sheet reads', () => {
  const { gas, session, state } = app();
  for (const [email, scope] of [['installer@example.test','manage'], ['editor@example.test','edit'], ['','view']]) {
    session.activeEmail = email;
    state.reads.length = 0;
    gas.getEditAccess_();
    const expected = state.reads.splice(0);
    assertScope(bundle(gas, { mode: 'edit', canManage: 'true' }), scope);
    assert.deepEqual(state.reads, expected);
  }
});

test('five files work without a pack and sheet messages remain separate', () => {
  const { gas } = app(false);
  const { en, pack } = bundle(gas);
  assert.equal(pack, null);
  assert.equal(en['common.cancel'], 'Cancel');
  const sheet = gas.getMessages_('server', 'ja');
  assert.equal(sheet['common.cancel'], 'Cancel');
  assert.ok(sheet['server.setup']);
  assert.equal(sheet['view.sceneCount'], undefined);
  assert.equal(gas.getMessages_('unknown', 'en')['edit.preview'], undefined);
});

test('a partial custom pack falls back per ID and keeps special characters inert through the harness', () => {
  const { gas } = app();
  const text = '</script><script>alert(1)</script>\u2028\u2029$&';
  let reads = 0;
  gas.hemisphereLanguagePack_ = () => {
    reads++;
    return {language: 'ja', label: '日本語', messages: [['common.cancel', text]]};
  };
  const template = gas.doGet({parameter: {mode:'public'}});
  assert.equal(reads, 1);
  assert.doesNotMatch(template.i18nJson, /[<>&\u2028\u2029]/);
  const html = renderPage('/?mode=public', template);
  const data = JSON.parse(html.match(/window\.__I18N__ = (.*);/)[1]);
  assert.equal(data.pack.messages['common.cancel'], text);
  assert.equal(data.pack.messages['common.save'], 'Save');
  assert.ok(!html.includes('<script>alert(1)'));
  assert.equal(gas.getMessages_('server','ja')['common.cancel'], text);
  assert.equal(gas.getMessages_('server','fr')['common.cancel'], 'Cancel');
});

test('a malformed pack, even outside the requested scope, is disabled as a whole', () => {
  const { gas } = app();
  const valid = gas.hemisphereLanguagePack_();
  const a = ['common.save','保存'];
  for (const bad of [null, {}, { ...valid, language: 'en' }, { ...valid, label: ' ' },
    { ...valid, messages: {} }, { ...valid, messages: [a,a] },
    { ...valid, messages: [a, ['server.setup', 'broken {name}']] },
    { ...valid, messages: [a, ['view.sceneCount', {one:'{count}',other:'many'}]] },
    { ...valid, messages: [a, ['view.unknownId','extra']] }]) {
    gas.hemisphereLanguagePack_ = () => bad;
    assert.equal(bundle(gas).pack, null);
  }
  gas.hemisphereLanguagePack_ = () => { throw new Error('private information'); };
  assert.equal(bundle(gas).pack, null);
  assert.equal(gas.getMessages_('server','ja')['common.save'], 'Save');
});

test('local harness simulates both distribution variants, scope and invalid links', () => {
  const read = query => {
    const match = renderPage('/?' + query).match(/window\.__I18N__ = (.*);/);
    assert.ok(match);
    return JSON.parse(match[1]);
  };
  assert.equal(read('mode=public&pack=none').pack, null);
  for (const [query, scope] of [['mode=public', 'view'], ['mode=edit&editKey=old', 'view'],
    ['mode=edit&role=viewer', 'view'], ['mode=edit&role=editor', 'edit'], ['mode=edit', 'manage']]) {
    assertScope(read(query + '&pack=ja'), scope);
  }
});
