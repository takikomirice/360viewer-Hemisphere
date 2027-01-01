const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../App.html'), 'utf8');
function client(saved, denied = false, pack = true) {
  const ui = source.match(/<script>\s*\/\/ @i18n-start([\s\S]*?)\/\/ @i18n-end\s*<\/script>/);
  assert.ok(ui, 'the distribution has a language runtime');
  const writes = [];
  const document = { documentElement: {}, querySelectorAll() { return []; } };
  const window = {
    document,
    get localStorage() {
      if (denied === 'access') throw Error('denied');
      return {
        getItem(key) {
          if (denied === 'read') throw Error('denied');
          return key === 'hemisphere.language' ? saved : null;
        },
        setItem(key,value) {
          if (denied) throw Error('denied');
          writes.push([key,value]);
        }
      };
    },
    __I18N__: {
      en: { 'common.title':'Tour', 'view.test':'{name} and {name}: {other}',
        'view.items': {one:'{count} item', other:'{count} items'} },
      pack: pack ? {language:'ja', label:'日本語', messages:{'common.title':'ツアー'}} : null
    }
  };
  const context = vm.createContext({window, document});
  vm.runInContext(ui[1], context);
  return { I18n: context.I18n, writes, document };
}

test('initial language ignores device preferences, unknown values and removed packs', () => {
  for (const [saved,pack,expected] of [[null,true,'en'], ['fr',true,'en'], ['ja',false,'en'], ['ja',true,'ja']]) {
    const { I18n, writes, document } = client(saved, false, pack);
    assert.equal(document.documentElement.lang, expected);
    assert.equal(document.title, expected === 'ja' ? 'ツアー' : 'Tour');
    I18n.setLanguage(expected);
    I18n.setLanguage('fr');
    if (!pack) I18n.setLanguage('ja');
    assert.equal(document.documentElement.lang, expected);
    assert.deepEqual(writes, []);
  }
});

test('blocked embedded storage still allows in-page changes', () => {
  for (const denied of ['access','read','write']) {
    const { I18n, document } = client('en',denied);
    I18n.setLanguage('ja');
    assert.equal(document.documentElement.lang,'ja');
    assert.equal(document.title,'ツアー');
    I18n.setLanguage('en');
    assert.equal(document.title,'Tour');
  }
});

test('formatting chooses singular for one only and never interpolates a value twice', () => {
  const { I18n } = client();
  assert.equal(I18n.t('view.test',{name:'$& {other} $$', other:'<>'}), '$& {other} $$ and $& {other} $$: <>');
  assert.deepEqual([0,1,2].map(count => I18n.t('view.items',{count})), ['0 items','1 item','2 items']);
});

test('only live targets are updated and replacing a binding does not stack listeners', () => {
  const { I18n, writes, document } = client();
  const attrs = new Map();
  const element = {
    isConnected:true, setAttribute(key,val){attrs.set(key, val);},
    getAttribute(key){return attrs.get(key) ?? null;}, hasAttribute(key){return attrs.has(key);},
    closest(){return null;}
  };
  document.querySelectorAll = () => element.isConnected ? [element] : [];
  let calls=0;
  I18n.bind(element, ()=>'old');
  I18n.bind(element, () => { calls++; return I18n.t('common.title'); });
  I18n.bind(element, () => I18n.t('common.title'),'aria-label');
  assert.equal(element.textContent,'Tour');
  assert.throws(() => I18n.bind(element, () => 'bad', 'innerHTML'));
  assert.throws(() => I18n.bind(element, () => 'bad', 'src'));
  I18n.setLanguage('ja');
  I18n.setLanguage('ja');
  assert.equal(calls,2);
  assert.equal(element.textContent,'ツアー');
  assert.equal(attrs.get('aria-label'),'ツアー');
  assert.deepEqual(writes,[['hemisphere.language','ja']]);
  element.isConnected=false;
  I18n.setLanguage('en');
  assert.equal(calls,2);
});
